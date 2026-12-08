// Daily notes, the store. Moved to the page: its two ends are now io.load() and io.save() over
// the generic store channel, and nothing else about it changed.

(function (root) {
  'use strict';

  function createNotes(io) {
  // Daily notes: one plain-text page per day, saved as you type. Nothing is formatted and nothing
  // is parsed — a note is whatever you typed. The only clever bit lives in the island: Ctrl+Enter
  // on a line turns that line into a task, and the line is ticked off here so you can see it went.
  //
  //   { version: 1, days: { "2026-11-09": { text, updated } } }
  //
  // Empty days are dropped on save, so the file stays as small as what you actually wrote.
  const MAX_TEXT = 20000; // a very long day; longer than this is almost certainly a paste gone wrong
  const KEEP_DAYS = 400; // a year and a bit of history, then the oldest empty-ish days go

  let store = { version: 1, days: {} };

  const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

  function dayOf(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  async function load() {
    const raw = (await io.load()) || {};
    const days = {};
    for (const [day, v] of Object.entries(raw.days || {})) {
      if (!isDay(day)) continue;
      const text = typeof v?.text === 'string' ? v.text.slice(0, MAX_TEXT) : '';
      if (!text.trim()) continue;
      days[day] = { text, updated: Number.isFinite(v.updated) ? v.updated : Date.now() };
    }
    // keep the most recent days only
    const keys = Object.keys(days).sort();
    for (const day of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete days[day];
    store = { version: 1, days };
  }

  function save() {
    io.save(store);
  }

  const get = (day = dayOf()) => ({ day, text: store.days[day]?.text || '' });

  function set(day, text) {
    if (!isDay(day)) return false;
    const clean = typeof text === 'string' ? text.slice(0, MAX_TEXT) : '';
    if (!clean.trim()) delete store.days[day];
    else store.days[day] = { text: clean, updated: Date.now() };
    save();
    return true;
  }

  // which days have something written on them, for the Week screen's little dot
  const written = () => Object.keys(store.days);

  async function start() {
    await load();
    io.log(`notes: ${Object.keys(store.days).length} day(s)`);
  }

    return { start, get, set, written, dayOf, all: () => ({ ...store }) };

  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { createNotes };
  else root.createNotes = createNotes;
})(typeof globalThis !== 'undefined' ? globalThis : this);
