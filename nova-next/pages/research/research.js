/* The Research Memory window.
 *
 * Two halves, because a decision log is read far more often than it is written: the day-ruled
 * margin on the left to find one again, and the record itself on the right with room to answer
 * all six questions properly. The island panel shows the same log, but it cannot be typed into
 * -- a notch window never takes the keyboard -- so this is where records are actually made.
 */
import { FIELDS, append, revise, current, history, missing, firstBreak, toCsv } from './decisions.js';

const $ = (id) => document.getElementById(id);
const api = window.research;

let log = [];
let openId = null;        // the record being revised, or null for a new one
let shots = [];           // the pictures on the record in the sheet
let stamped = '';         // the seal of the record just saved, so it can be stamped once

/* ---- the words for a moment ------------------------------------------------------------- */

const sameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

function dayLabel(ms) {
  const d = new Date(ms);
  const now = new Date();
  if (sameDay(d, now)) return 'Today';
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (sameDay(d, y)) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

const clock = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });

/* The seal: when the record was written, and the first bytes of the fingerprint that moment
 * left. Together they are why this is a record and not a note. */
const sealOf = (e) => {
  const d = new Date(e.at);
  const day = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toUpperCase();
  return `${day} · ${clock(e.at)} · ${(e.hash || '').slice(0, 8).toUpperCase()}`;
};

/* ---- the margin ---------------------------------------------------------------------------- */

function matches(e, q) {
  if (!q) return true;
  const hay = FIELDS.map((f) => e[f] || '').join(' ').toLowerCase();
  return hay.includes(q);
}

function renderList() {
  const q = $('q').value.trim().toLowerCase();
  const rows = current(log).filter((e) => matches(e, q));
  const list = $('list');
  list.textContent = '';

  if (rows.length === 0) {
    const p = document.createElement('p');
    p.className = 'shots-none';
    p.textContent = log.length === 0
      ? 'No records yet.'
      : 'No record says that.';
    list.append(p);
    return;
  }

  let day = null;
  let items = null;
  for (const e of rows) {
    const label = dayLabel(e.at);
    if (label !== day) {
      day = label;
      const wrap = document.createElement('div');
      wrap.className = 'day';
      const h = document.createElement('p');
      h.className = 'day-label';
      h.textContent = label;
      items = document.createElement('div');
      items.className = 'day-items';
      wrap.append(h, items);
      list.append(wrap);
    }

    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rec';
    if (e.id === openId) b.setAttribute('aria-current', 'true');

    const t = document.createElement('span');
    t.className = 'rec-time';
    t.textContent = clock(e.at);

    const text = document.createElement('span');
    text.className = 'rec-text';
    text.dir = 'auto';
    text.textContent = e.decision || '(no decision written)';

    b.append(t, text);

    if (e.rev > 0) {
      const r = document.createElement('span');
      r.className = 'rec-mark';
      r.textContent = `rev ${e.rev}`;
      b.append(r);
    }
    if ((e.shots || []).length > 0) {
      const s = document.createElement('span');
      s.className = 'rec-shot';
      b.append(s);
    }
    const gaps = missing(e).length;
    if (gaps > 0) {
      const g = document.createElement('span');
      g.className = 'rec-gaps';
      g.textContent = String(gaps);
      g.title = `${gaps} of the six still unanswered`;
      b.append(g);
    }

    b.addEventListener('click', () => openRecord(e.id));
    items.append(b);
  }
}

async function renderChain() {
  const el = $('chain');
  if (log.length === 0) {
    el.textContent = 'Write the decision the moment you take it.';
    el.classList.remove('broken');
    return;
  }
  const bad = await firstBreak(log);
  const n = current(log).length;
  el.classList.toggle('broken', bad !== -1);
  el.textContent = bad === -1
    ? `${n} record${n === 1 ? '' : 's'} · unaltered since written`
    : 'A record no longer matches its seal — it was changed after it was written';
}

/* ---- the record ------------------------------------------------------------------------------ */

function renderShots() {
  const strip = $('shots');
  strip.textContent = '';
  if (shots.length === 0) {
    const p = document.createElement('p');
    p.className = 'shots-none';
    p.textContent = 'A gel, a plate, a plot, the sample as it looked that day.';
    strip.append(p);
    return;
  }
  shots.forEach((s, i) => {
    const d = document.createElement('div');
    d.className = 'shot';
    const img = document.createElement('img');
    img.src = s.data;
    img.alt = s.name || '';
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '×';
    x.setAttribute('aria-label', `Remove ${s.name || 'this picture'}`);
    x.addEventListener('click', () => { shots.splice(i, 1); renderShots(); });
    d.append(img, x);
    strip.append(d);
  });
}

function showSheet(on) {
  $('sheet').hidden = !on;
  $('blank').hidden = on;
}

function openRecord(id) {
  const e = current(log).find((x) => x.id === id);
  if (!e) return;
  openId = id;
  shots = (e.shots || []).slice();
  $('f-decision').value = e.decision || '';
  for (const f of FIELDS) if (f !== 'decision') $(`f-${f}`).value = e[f] || '';
  $('rev').textContent = e.rev > 0 ? `revision ${e.rev}` : '';
  $('save').textContent = 'Save revision';
  $('seal').textContent = sealOf(e);
  $('seal').classList.toggle('fresh', e.hash === stamped);

  // what it said before, because an amended record has to keep saying what it used to
  const past = $('past');
  const all = history(log, e.of || e.id).filter((x) => x.hash !== e.hash);
  past.hidden = all.length === 0;
  past.textContent = '';
  if (all.length > 0) {
    const h = document.createElement('h2');
    h.textContent = 'Earlier wording';
    past.append(h);
    for (const old of all) {
      const p = document.createElement('p');
      p.dir = 'auto';
      const b = document.createElement('b');
      b.textContent = `${clock(old.at)} `;
      p.append(b, document.createTextNode(old.decision || '(no decision written)'));
      past.append(p);
    }
  }

  renderShots();
  showSheet(true);
  renderList();
  $('f-decision').focus();
}

function newRecord() {
  openId = null;
  shots = [];
  $('f-decision').value = '';
  for (const f of FIELDS) if (f !== 'decision') $(`f-${f}`).value = '';
  $('rev').textContent = '';
  $('save').textContent = 'Save record';
  $('seal').textContent = 'not yet written';
  $('seal').classList.remove('fresh');
  $('past').hidden = true;
  renderShots();
  showSheet(true);
  renderList();
  $('f-decision').focus();
}

function say(text) {
  $('note').textContent = text;
  setTimeout(() => { if ($('note').textContent === text) $('note').textContent = ''; }, 3200);
}

async function save() {
  const values = { shots };
  for (const f of FIELDS) values[f] = $(`f-${f}`).value;
  if (!values.decision.trim()) {
    say('A record needs the decision itself.');
    $('f-decision').focus();
    return;
  }
  /* A revision is a new entry that points at the first one. Nothing is overwritten and nothing
   * is deleted -- that is the whole point of keeping it this way. */
  log = openId ? await revise(log, openId, values) : await append(log, values);
  await api.set(log);
  const made = log.at(-1);
  stamped = made.hash;
  openId = made.of || made.id;
  await renderChain();
  openRecord(openId);
  say('Sealed');
}

async function addPicture() {
  const r = await api.pickImage();
  if (!r || r.error) {
    if (r && r.error !== 'cancelled') {
      say(r.error === 'too-big' ? 'That picture is over 4 MB.'
        : r.error === 'not-a-picture' ? 'That file is not a picture.'
        : 'That picture could not be read.');
    }
    return;
  }
  if (shots.length >= 6) { say('Six pictures is the limit for one record.'); return; }
  shots = [...shots, { data: r.data, name: r.name }];
  renderShots();
}

async function exportCsv() {
  if (log.length === 0) { say('Nothing to export yet.'); return; }
  const name = `research-decisions-${new Date().toISOString().slice(0, 10)}`;
  const r = await api.exportText(name, toCsv(log));
  const path = r && r.path;
  /* Shown in the folder, not just written to it. A file that appears somewhere nobody opened
   * is a file its owner thinks never saved. */
  if (path) api.reveal(path);
  say(path ? 'Saved to Downloads' : 'Could not save');
}

/* ---- wiring ------------------------------------------------------------------------------------ */

$('new').addEventListener('click', newRecord);
$('save').addEventListener('click', save);
$('add-img').addEventListener('click', addPicture);
$('export').addEventListener('click', exportCsv);
$('q').addEventListener('input', renderList);
$('close').addEventListener('click', () => api.window('close'));
$('min').addEventListener('click', () => api.window('minimize'));

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { showSheet(false); openId = null; renderList(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'n') { e.preventDefault(); newRecord(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (!$('sheet').hidden) save(); }
});

(async () => {
  const stored = await api.get();
  log = Array.isArray(stored) ? stored : [];
  await renderChain();
  renderList();
})();
