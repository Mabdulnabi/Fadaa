// Tasks, the store. The same logic that used to live in the main process, moved to the page: the
// only things that changed are its two ends, which are now `io.load()` and `io.save()` over the
// generic store channel. Nothing here knows about Electron, Rust, or where the JSON lands.
//
// Made with an `io`:
//   load()               -> the saved object, or null
//   save(store)          -> persists it (may be async; nothing waits on it)
//   changed(day, week)   -> called after every change, so the views can redraw
//   log(message)
//
// In the island:   createTasks({ load: () => bridge.store.get('tasks', 'data'), ... })
// In the tests:    an object over a plain variable.

(function (root) {
  'use strict';

  function createTasks(io) {
  // Tasks: the heart of Miqat. One-off tasks live in tasks.json with the day they belong to;
  // repeating tasks live beside them as series, and only the days you ticked are written down.
  //
  //   { version: 1,
  //     tasks:  [{ id, text, day, done, doneAt, due, carried, order, created }],   // day null = Inbox
  //     series: [{ id, text, due, order, created, repeat: { every, interval, days }, from, until }],
  //     log:    { "<seriesId>@<day>": { done: true, doneAt } } }
  //
  // A task with day: null sits in the Inbox: it belongs to no day, waits there as long as you like,
  // and is dragged onto a day when you decide to do it.
  //
  // Carry-forward: an unfinished one-off task from an earlier day moves to today by itself, and
  // `carried` counts how many days it has slipped. Finished tasks stay on the day they were
  // finished, so Insights can still see them. A series never carries forward — it simply comes
  // round again on its next matching day.
  const EMPTY = { version: 1, tasks: [], series: [], log: {} };
  const MAX_TEXT = 500;
  const EVERY = ['day', 'week', 'month'];

  let store = EMPTY;
  let dayTimer = null;
  let today = '';

  // ---- days are plain local YYYY-MM-DD strings: no timezone surprises when the clock changes ----
  function dayOf(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function parseDay(s) {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 86400000);

  // ---- reading what is on disk: never trust it, it is a file the user can edit ----
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const bool = (v) => v === true;
  const num = (v, lo, hi, dflt) => (Number.isFinite(v) ? Math.min(Math.max(Math.round(v), lo), hi) : dflt);
  const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(+parseDay(v));
  const isDue = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

  function cleanRepeat(r) {
    if (!r || typeof r !== 'object' || !EVERY.includes(r.every)) return null;
    const out = { every: r.every, interval: num(r.interval, 1, 52, 1) };
    if (r.every === 'week') {
      const days = Array.isArray(r.days) ? [...new Set(r.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
      out.days = days.length ? days.sort() : [new Date().getDay()];
    }
    return out;
  }

  function cleanTask(t, i) {
    const text = str(t?.text, MAX_TEXT);
    // day null is the Inbox; anything else must be a real day or the row is dropped
    if (!text || (t.day !== null && !isDay(t.day))) return null;
    return {
      id: str(t.id, 40) || newId(),
      text,
      day: t.day ?? null,
      done: bool(t.done),
      doneAt: Number.isFinite(t.doneAt) ? t.doneAt : null,
      due: isDue(t.due) ? t.due : null,
      carried: num(t.carried, 0, 9999, 0),
      order: num(t.order, 0, 1e6, i),
      created: Number.isFinite(t.created) ? t.created : Date.now(),
    };
  }

  function cleanSeries(s, i) {
    const text = str(s?.text, MAX_TEXT);
    const repeat = cleanRepeat(s?.repeat);
    if (!text || !repeat) return null;
    return {
      id: str(s.id, 40) || newId(),
      text,
      repeat,
      due: isDue(s.due) ? s.due : null,
      order: num(s.order, 0, 1e6, i),
      from: isDay(s.from) ? s.from : dayOf(),
      until: isDay(s.until) ? s.until : null,
      created: Number.isFinite(s.created) ? s.created : Date.now(),
    };
  }

  async function load() {
    const raw = (await io.load()) || EMPTY;
    const tasks = (Array.isArray(raw.tasks) ? raw.tasks : []).map(cleanTask).filter(Boolean);
    const series = (Array.isArray(raw.series) ? raw.series : []).map(cleanSeries).filter(Boolean);
    const ids = new Set(series.map((s) => s.id));
    const logs = {};
    for (const [k, v] of Object.entries(raw.log || {})) {
      const [sid, day] = String(k).split('@');
      if (!ids.has(sid) || !isDay(day) || !v?.done) continue;
      logs[k] = { done: true, doneAt: Number.isFinite(v.doneAt) ? v.doneAt : null };
    }
    store = { version: 1, tasks, series, log: logs };
  }

  // Written straight through, not debounced: the file is small, writes only happen when the user
  // does something, and a delay would mean a task typed just before a crash is lost. The write
  // itself is a channel call now, so it returns before the bytes land; the copy in memory is the
  // one the island reads, so nothing waits on it.
  function save() {
    io.save(store);
  }

  let seq = 0;
  const newId = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  // ---- carry-forward ----
  // Every unfinished one-off task left on an earlier day moves to today, keeping its place in the
  // order and counting the slip. Done tasks are left where they were.
  function carryForward() {
    const now = dayOf();
    let moved = 0;
    for (const t of store.tasks) {
      if (t.done || t.day === null || t.day >= now) continue;
      t.carried += Math.max(1, daysBetween(t.day, now));
      t.day = now;
      moved++;
    }
    if (moved) {
      io.log(`tasks: ${moved} carried forward to ${now}`);
      save();
    }
    return moved;
  }

  // ---- repeating tasks ----
  function dueOn(s, day) {
    if (day < s.from || (s.until && day > s.until)) return false;
    const d = parseDay(day);
    const r = s.repeat;
    if (r.every === 'day') return daysBetween(s.from, day) % r.interval === 0;
    if (r.every === 'week') {
      if (!r.days.includes(d.getDay())) return false;
      // whole weeks since the Sunday of the week the series started
      const start = parseDay(s.from);
      start.setDate(start.getDate() - start.getDay());
      return Math.floor(Math.round((d - start) / 86400000) / 7) % r.interval === 0;
    }
    // monthly: the same date each interval of months, and the last day of a short month instead
    const from = parseDay(s.from);
    const months = (d.getFullYear() - from.getFullYear()) * 12 + (d.getMonth() - from.getMonth());
    if (months < 0 || months % r.interval !== 0) return false;
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return d.getDate() === Math.min(from.getDate(), last);
  }

  // what the island shows for one day: the one-off tasks of that day, then the series due on it
  function listFor(day) {
    const out = store.tasks
      .filter((t) => t.day === day)
      .map((t) => ({ ...t, kind: 'task' }));
    for (const s of store.series) {
      if (!dueOn(s, day)) continue;
      const hit = store.log[`${s.id}@${day}`];
      out.push({
        id: s.id, kind: 'series', text: s.text, day, due: s.due, carried: 0, order: s.order,
        created: s.created, repeat: s.repeat, done: !!hit, doneAt: hit?.doneAt ?? null,
      });
    }
    return out.sort((a, b) => a.order - b.order || a.created - b.created);
  }

  function snapshot(day = dayOf()) {
    const items = listFor(day);
    return {
      day,
      items,
      done: items.filter((t) => t.done).length,
      total: items.length,
      carried: items.filter((t) => t.carried > 0 && !t.done).length,
    };
  }

  function push() {
    io.changed(snapshot(), week());
  }

  // ---- the things the island asks for ----
  // day: a YYYY-MM-DD string, or null for the Inbox
  function add(text, { due = null, repeat = null, day = dayOf() } = {}) {
    const clean = str(text, MAX_TEXT);
    if (!clean) return null;
    const order = Math.max(-1, ...store.tasks.map((t) => t.order), ...store.series.map((s) => s.order)) + 1;
    const rep = cleanRepeat(repeat);
    if (rep) {
      const s = cleanSeries({ id: newId(), text: clean, repeat: rep, due, order, from: day, created: Date.now() }, order);
      store.series.push(s);
    } else {
      const safeDay = day === null ? null : (isDay(day) ? day : dayOf());
      const t = cleanTask({ id: newId(), text: clean, day: safeDay, due, order, created: Date.now() }, order);
      store.tasks.push(t);
    }
    save();
    push();
    return true;
  }

  function setDone(id, day, done) {
    const t = store.tasks.find((x) => x.id === id);
    if (t) {
      t.done = !!done;
      t.doneAt = done ? Date.now() : null;
      // ticked on a later day than it was planned for: it was finished that day. An Inbox task
      // that gets ticked lands on the day it was ticked, so it shows up in Insights.
      if (done && isDay(day)) t.day = day;
    } else {
      const s = store.series.find((x) => x.id === id);
      if (!s || !isDay(day)) return false;
      const key = `${s.id}@${day}`;
      if (done) store.log[key] = { done: true, doneAt: Date.now() };
      else delete store.log[key];
    }
    save();
    push();
    return true;
  }

  function edit(id, text) {
    const clean = str(text, MAX_TEXT);
    if (!clean) return false;
    const item = store.tasks.find((x) => x.id === id) || store.series.find((x) => x.id === id);
    if (!item) return false;
    item.text = clean;
    save();
    push();
    return true;
  }

  // removing a repeating task removes the whole series and the days ticked off it
  function remove(id) {
    const before = store.tasks.length + store.series.length;
    store.tasks = store.tasks.filter((t) => t.id !== id);
    store.series = store.series.filter((s) => s.id !== id);
    for (const k of Object.keys(store.log)) if (k.startsWith(`${id}@`)) delete store.log[k];
    if (store.tasks.length + store.series.length === before) return false;
    save();
    push();
    return true;
  }

  // Drag a task onto another day, or onto the Inbox (day null). Only one-off tasks move: a series
  // belongs to its rule, not to a day, so moving one is refused rather than silently ignored.
  // `before` is the id of the task it was dropped above, so it lands where it was dropped.
  function move(id, day, before = null) {
    const t = store.tasks.find((x) => x.id === id);
    if (!t) return false;
    if (day !== null && !isDay(day)) return false;
    t.day = day;
    if (day !== null && t.done) {
      t.done = false;
      t.doneAt = null;
    }
    t.carried = 0; // you moved it on purpose; it is not a slip any more
    if (before) {
      const target = store.tasks.find((x) => x.id === before);
      if (target) {
        // sit just above the task it was dropped on, nudging the rest down
        const at = target.order;
        for (const x of store.tasks) if (x !== t && x.order >= at) x.order += 1;
        for (const x of store.series) if (x.order >= at) x.order += 1;
        t.order = at;
      }
    } else {
      t.order = Math.max(-1, ...store.tasks.map((x) => x.order), ...store.series.map((x) => x.order)) + 1;
    }
    save();
    push();
    return true;
  }

  // everything with no day, oldest first
  function inbox() {
    return store.tasks
      .filter((t) => t.day === null && !t.done)
      .sort((a, b) => a.order - b.order || a.created - b.created)
      .map((t) => ({ ...t, kind: 'task' }));
  }

  // the next `count` days from `from`, each with its own list: what the Week screen draws
  function week(from = dayOf(), count = 7) {
    const start = isDay(from) ? from : dayOf();
    const days = [];
    for (let i = 0; i < count; i++) {
      const d = parseDay(start);
      d.setDate(d.getDate() + i);
      const day = dayOf(d);
      const items = listFor(day);
      days.push({ day, items, done: items.filter((t) => t.done).length, total: items.length });
    }
    return { from: start, today: dayOf(), days, inbox: inbox() };
  }

  // the island sends the ids in their new order; anything it doesn't name keeps its place
  function reorder(ids) {
    if (!Array.isArray(ids)) return false;
    const byId = new Map();
    for (const t of store.tasks) byId.set(t.id, t);
    for (const s of store.series) byId.set(s.id, s);
    let n = 0;
    for (const id of ids) {
      const item = byId.get(String(id));
      if (item) item.order = n++;
    }
    save();
    push();
    return true;
  }

  // ---- the day turning over ----
  function scheduleMidnight() {
    clearTimeout(dayTimer);
    const next = new Date();
    next.setHours(24, 0, 20, 0); // twenty seconds past, so the date has certainly moved
    dayTimer = setTimeout(onNewDay, Math.max(1000, next - Date.now()));
  }
  function onNewDay() {
    today = dayOf();
    carryForward();
    push();
    scheduleMidnight();
  }
  // the PC may have been asleep over midnight, so check whenever anything asks
  function checkDay() {
    if (dayOf() === today) return;
    onNewDay();
  }

  async function start() {
    await load();
    today = dayOf();
    carryForward();
    scheduleMidnight();
    io.log(`tasks: ${store.tasks.length} task(s), ${store.series.length} series`);
  }

    return {
      start, snapshot, week, inbox, add, setDone, edit, remove, reorder, move, checkDay, carryForward, dayOf,
      // Insights reads this
      all: () => ({ ...store }),
      // the midnight timer holds the page open otherwise
      stop: () => clearTimeout(dayTimer),
    };

  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { createTasks };
  else root.createTasks = createTasks;
})(typeof globalThis !== 'undefined' ? globalThis : this);
