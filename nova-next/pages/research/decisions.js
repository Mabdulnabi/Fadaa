/* Research Memory -- the decision log.
 *
 * The problem it answers is not "what did I change", which the files already say, but "why did
 * I change it", which nothing says two months later. So the whole design is built around the
 * one moment that matters: the moment the decision is taken, when the reason is still known and
 * the person is in the middle of something else and will not stop to fill in a form.
 *
 * Four things follow from that, and they are the whole framework:
 *
 *   1. An entry is valid the instant it has a decision in it. Every other column may be empty
 *      and filled in later. A log that demands six fields before it will accept anything is a
 *      log that gets written at the end of the week, from memory, which is the thing being
 *      fixed.
 *
 *   2. Evidence is picked up, not typed. The island is already watching the clipboard, the
 *      shelf and the window in front; at the moment of writing it can offer what you were just
 *      looking at, with the time it was taken. Evidence you have to go and find is evidence
 *      that gets described instead of attached.
 *
 *   3. Nothing is ever edited away. A change writes a new revision that points back at the one
 *      before it, and the old text stays readable. This is the user's own second rule, made
 *      part of the shape of the data rather than left to discipline.
 *
 *   4. The log can show it was not written afterwards. Each entry carries a hash over its own
 *      contents and the hash before it, so the entries form a chain. Rewrite any past entry and
 *      every hash after it stops matching, and the app says so. That is what turns a pile of
 *      notes into something a supervisor or a journal can be shown: not proof that the entries
 *      are true, but proof that they have not been quietly changed since.
 *
 * The chain is a local record, not a notarisation -- anyone holding the file could rebuild it
 * from scratch. What it rules out is the ordinary thing: editing one old row and leaving the
 * rest alone. It is honest about being that and no more.
 */

export const FIELDS = ['activity', 'decision', 'reason', 'evidence', 'impact'];

/** The columns a Research Decision Log is meant to have, in the order they are meant to be read. */
export const COLUMNS = [
  { key: 'at', en: 'Date', ar: 'التاريخ' },
  { key: 'activity', en: 'Research activity', ar: 'النشاط البحثي' },
  { key: 'decision', en: 'Decision', ar: 'القرار' },
  { key: 'reason', en: 'Reason', ar: 'سبب القرار' },
  { key: 'evidence', en: 'Evidence', ar: 'الدليل' },
  { key: 'impact', en: 'Impact', ar: 'التأثير' },
];

const enc = new TextEncoder();

/** Hex SHA-256. The WebView has SubtleCrypto; without it the chain is simply not claimed. */
async function sha256(text) {
  if (!globalThis.crypto?.subtle) return '';
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* What goes into the hash, written one fixed way so the same entry always hashes the same.
 * Field order is fixed here rather than taken from the object, because object order is not
 * something to trust a record to. */
const body = (e) =>
  [
    e.id, e.at, e.rev ?? 0, e.of ?? '',
    ...FIELDS.map((f) => e[f] ?? ''),
    // the pictures are part of the record, so they are part of what the seal covers: swapping
    // the photograph of a contaminated sample has to break the chain exactly as editing the
    // sentence about it does
    (e.shots || []).map((s) => `${s.name || ''}:${s.data || ''}`).join('\u0001'),
    e.prev ?? '',
  ].join('\u0000');

/** The entry, sealed: its hash over its own contents and the hash of the one before it. */
export async function seal(entry, prevHash) {
  const e = { ...entry, prev: prevHash || '' };
  return { ...e, hash: await sha256(body(e)) };
}

/**
 * Where the chain first stops matching, or -1 when the whole log holds.
 *
 * Returns an index rather than a yes/no so the list can mark the exact entry that no longer
 * agrees with its own hash -- "something was changed" is not useful; "this row was changed" is.
 */
export async function firstBreak(log) {
  let prev = '';
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (!e.hash) return i;
    const want = await sha256(body({ ...e, prev }));
    if (want !== e.hash) return i;
    prev = e.hash;
  }
  return -1;
}

/** A new entry, sealed onto the end of the log. The log is kept oldest-first. */
export async function append(log, fields) {
  const entry = {
    id: `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    at: Date.now(),
    rev: 0,
    of: '',
    shots: (fields.shots || []).slice(0, 6),
    ...Object.fromEntries(FIELDS.map((f) => [f, (fields[f] || '').trim()])),
  };
  return [...log, await seal(entry, log.at(-1)?.hash || '')];
}

/**
 * A changed entry, appended as a new revision rather than written over the old one.
 *
 * The old entry stays exactly where it is, with its hash intact -- which is the point: the
 * chain would break if it did not. `of` points back at the entry this revises, so the list can
 * show a decision's history as one thing.
 */
export async function revise(log, id, fields) {
  const was = log.find((e) => e.id === id);
  if (!was) return log;
  const root = was.of || was.id;
  const rev = Math.max(...log.filter((e) => e.id === root || e.of === root).map((e) => e.rev || 0)) + 1;
  const entry = {
    id: `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    at: Date.now(),
    rev,
    of: root,
    shots: (fields.shots ?? was.shots ?? []).slice(0, 6),
    ...Object.fromEntries(FIELDS.map((f) => [f, (fields[f] ?? was[f] ?? '').trim()])),
  };
  return [...log, await seal(entry, log.at(-1)?.hash || '')];
}

/** The newest revision of each decision, newest decision first -- what the list shows. */
export function current(log) {
  const latest = new Map();
  for (const e of log) {
    const root = e.of || e.id;
    const have = latest.get(root);
    if (!have || (e.rev || 0) >= (have.rev || 0)) latest.set(root, e);
  }
  return [...latest.values()].sort((a, b) => b.at - a.at);
}

/** Every revision of one decision, oldest first. */
export const history = (log, root) =>
  log.filter((e) => e.id === root || e.of === root).sort((a, b) => (a.rev || 0) - (b.rev || 0));

/** Which of the six columns this entry still has nothing in. */
export const missing = (e) => FIELDS.filter((f) => !(e[f] || '').trim());

const csvCell = (v) => {
  const s = String(v ?? '');
  /* Excel reads a cell that opens with = + - @ as a formula, so a decision written "=25C" would
   * be run rather than read. A leading apostrophe is how a spreadsheet is told it is text. */
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

/**
 * The log as a spreadsheet, in the six columns, with the hash alongside.
 *
 * It opens in Excel and it leaves with the person -- a log that only exists inside one app is a
 * log they cannot hand to a supervisor, attach to a thesis, or keep after they stop using this.
 * The byte-order mark is there so Excel reads the Arabic as UTF-8 instead of mojibake.
 */
export function toCsv(log, lang = 'en') {
  const head = COLUMNS.map((c) => (lang === 'ar' ? c.ar : c.en));
  const rows = current(log).map((e) =>
    COLUMNS.map((c) => (c.key === 'at' ? new Date(e.at).toISOString() : e[c.key] || '')),
  );
  const all = [
    [...head, 'Pictures', 'Revision', 'Entry hash'],
    ...rows.map((r, i) => [...r, (current(log)[i].shots || []).length, current(log)[i].rev || 0, (current(log)[i].hash || '').slice(0, 16)]),
  ];
  return `﻿${all.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
