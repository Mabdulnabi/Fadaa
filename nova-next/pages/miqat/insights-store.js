// Insights, the store. Moved to the page. It reads finished tasks straight from the task store
// it is handed, and owns only the focus minutes, which now live on the generic store channel.

(function (root) {
  'use strict';

  function createInsights(io) {
  // Insights: what actually happened. Two things are counted — tasks finished, and focus minutes —
  // and they are kept apart on purpose. They are different measures, so they are never drawn on one
  // pair of axes; the island shows them as two small charts.
  //
  // Finished tasks are not stored here: tasks.js already knows them, because a task keeps the day
  // it was finished on. Focus has nowhere else to live, so this file owns it:
  //
  //   insights.json = { version: 1, focus: { "2026-11-09": {
  //     minutes, sessions,
  //     byTask: { "<taskId>": { text, minutes, sessions } }   // only sessions aimed at a task
  //   } } }
  //
  // A session can be aimed at one task, and then the minutes are counted twice over: once for the
  // day, once against that task. The task's text is copied in, so the record still reads properly
  // after the task is finished and cleared away.
  //
  // Only a focus session that ran to its end is counted. One abandoned halfway is not work done,
  // and counting it would make the number flattering and useless.
  const KEEP_DAYS = 400;
  const MAX_MIN = 24 * 60; // a day's worth; anything above is a bad message, not a long session

  let store = { version: 1, focus: {} };
  let tasks = null;

  const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  function dayOf(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function parseDay(s) {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function shift(day, n) {
    const d = parseDay(day);
    d.setDate(d.getDate() + n);
    return dayOf(d);
  }

  async function load() {
    const raw = (await io.load()) || {};
    const focus = {};
    for (const [day, v] of Object.entries(raw.focus || {})) {
      if (!isDay(day)) continue;
      const minutes = Number.isFinite(v?.minutes) ? Math.min(Math.max(Math.round(v.minutes), 0), MAX_MIN) : 0;
      const sessions = Number.isFinite(v?.sessions) ? Math.min(Math.max(Math.round(v.sessions), 0), 500) : 0;
      if (!minutes && !sessions) continue;
      const byTask = {};
      for (const [id, t] of Object.entries(v.byTask || {})) {
        const text = typeof t?.text === 'string' ? t.text.trim().slice(0, 200) : '';
        const mins = Number.isFinite(t?.minutes) ? Math.min(Math.max(Math.round(t.minutes), 0), MAX_MIN) : 0;
        if (!text || !mins || typeof id !== 'string' || !id) continue;
        byTask[id] = {
          text,
          minutes: mins,
          sessions: Number.isFinite(t.sessions) ? Math.min(Math.max(Math.round(t.sessions), 0), 500) : 1,
        };
      }
      focus[day] = { minutes, sessions, byTask };
    }
    const keys = Object.keys(focus).sort();
    for (const day of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete focus[day];
    store = { version: 1, focus };
  }

  // a finished focus session, in minutes, optionally aimed at one task
  function logFocus(minutes, task = null) {
    const m = Number.isFinite(minutes) ? Math.round(minutes) : 0;
    if (m <= 0 || m > MAX_MIN) return false;
    const day = dayOf();
    const cur = store.focus[day] || { minutes: 0, sessions: 0, byTask: {} };
    const byTask = { ...(cur.byTask || {}) };
    const id = typeof task?.id === 'string' ? task.id.slice(0, 40) : '';
    const text = typeof task?.text === 'string' ? task.text.trim().slice(0, 200) : '';
    if (id && text) {
      const was = byTask[id] || { text, minutes: 0, sessions: 0 };
      // the text is refreshed, so a task renamed mid-week reads as its current self
      byTask[id] = { text, minutes: Math.min(was.minutes + m, MAX_MIN), sessions: was.sessions + 1 };
    }
    store.focus[day] = {
      minutes: Math.min(cur.minutes + m, MAX_MIN),
      sessions: cur.sessions + 1,
      byTask,
    };
    io.save(store);
    return true;
  }

  const focusOn = (day) => store.focus[day]?.minutes || 0;

  // how many tasks were finished on a day. tasks.js keeps a finished task on the day it was
  // finished, so this is just a count — repeating tasks come from their own log.
  function doneOn(day, all) {
    let n = 0;
    for (const t of all.tasks) if (t.done && t.day === day) n++;
    for (const key of Object.keys(all.log)) if (key.endsWith(`@${day}`)) n++;
    return n;
  }

  // days in a row, counting back from today, with at least one task finished. Today not counting
  // yet does not break the streak — the day is not over.
  function streak(all) {
    const today = dayOf();
    let day = doneOn(today, all) > 0 ? today : shift(today, -1);
    let n = 0;
    for (let i = 0; i < KEEP_DAYS; i++) {
      if (doneOn(day, all) === 0) break;
      n++;
      day = shift(day, -1);
    }
    return n;
  }

  // the last `count` days, oldest first: what the two charts draw
  function summary(count = 7) {
    const all = tasks ? tasks.all() : { tasks: [], series: [], log: {} };
    const today = dayOf();
    const days = [];
    for (let i = count - 1; i >= 0; i--) {
      const day = shift(today, -i);
      days.push({ day, done: doneOn(day, all), minutes: focusOn(day), today: day === today });
    }
    // where the week's focus went, most minutes first
    const totals = new Map();
    for (const d of days) {
      for (const [id, t] of Object.entries(store.focus[d.day]?.byTask || {})) {
        const was = totals.get(id) || { id, text: t.text, minutes: 0, sessions: 0 };
        was.text = t.text;
        was.minutes += t.minutes;
        was.sessions += t.sessions;
        totals.set(id, was);
      }
    }
    // most minutes first; on a tie the task you came back to more often, then by name, so the
    // order never depends on which one happened to be logged first
    const onTasks = [...totals.values()].sort(
      (a, b) => b.minutes - a.minutes || b.sessions - a.sessions || a.text.localeCompare(b.text, 'ar'),
    );

    const open = all.tasks.filter((t) => !t.done && t.day !== null).length;
    const carried = all.tasks.filter((t) => !t.done && t.carried > 0).length;
    return {
      days,
      done: days.reduce((s, d) => s + d.done, 0),
      minutes: days.reduce((s, d) => s + d.minutes, 0),
      sessions: days.reduce((s, d) => s + (store.focus[d.day]?.sessions || 0), 0),
      best: days.reduce((b, d) => (d.done > b.done ? d : b), days[0]),
      streak: streak(all),
      onTasks,
      aimed: onTasks.reduce((s, t) => s + t.minutes, 0),
      open,
      carried,
    };
  }

  async function start(tasksModule) {
    tasks = tasksModule;
    await load();
    const days = Object.keys(store.focus).length;
    io.log(`insights: focus logged on ${days} day(s)`);
  }

    return { start, logFocus, summary, dayOf, all: () => ({ ...store }) };

  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { createInsights };
  else root.createInsights = createInsights;
})(typeof globalThis !== 'undefined' ? globalThis : this);
