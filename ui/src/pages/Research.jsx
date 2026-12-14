import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowDownToLine, ChevronLeft, ClipboardPaste, FileStack, Plus, Search, ShieldCheck, Trash2 } from 'lucide-react';
import bridge from '../lib/nova';
import { FIELDS, append, current, firstBreak, history, missing, revise, toCsv } from '../lib/decisions';

/* Research Memory, on the island. The reasoning behind the data is in lib/decisions.js.
 *
 * Two things shape what is on screen.
 *
 * The list is a notebook's margin, not a stack of cards. Records hang off the day they were
 * taken, under a hairline rule, because the date is how anyone looks for one of these again --
 * "it was the week we changed the incubation" is how people remember, not "it was the fourth
 * entry". Each row is a time, a decision and nothing else; a row of icons repeated forty times
 * is noise, and the eye has to be able to run down the left edge.
 *
 * The record itself is a sheet, which is the one place anything is written. A form that lives
 * in the list makes every row tall and every field cramped; opening it gives the six columns
 * the room to be answered properly, and the list stays readable.
 *
 * The seal at the foot of the sheet is the signature of the whole thing: the moment it was
 * written and the fingerprint that moment left. It is the reason this is a record rather than
 * a note, so it is the one piece of warmth on the page -- gold, which this app already keeps
 * for times, and spaced like something stamped rather than typed. There is no third typeface
 * here; the instrument feel is tabular figures and tracking.
 *
 * Keystrokes are stopped at every field. The pager turns the arrow keys into page changes on
 * the window, so a field that lets a keydown past it cannot be typed in at all.
 */

const LABEL = { activity: 'Activity', decision: 'Decision', reason: 'Reason', evidence: 'Evidence', impact: 'Impact' };
const HINT = {
  activity: 'Which experiment, sample set or stage',
  decision: 'What you decided — e.g. raised incubation 25 → 30°C',
  reason: 'A pilot result, a measurement problem, a supervisor, a paper',
  evidence: 'What backs it: a reading, a reference, a lab note',
  impact: 'What it changes: the design, the sample count, the analysis',
};

const DAY = { weekday: 'long', day: 'numeric', month: 'long' };
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

function dayLabel(ms) {
  const d = new Date(ms);
  const t = new Date();
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, t)) return 'Today';
  const y = new Date(t);
  y.setDate(t.getDate() - 1);
  if (same(d, y)) return 'Yesterday';
  return d.toLocaleDateString([], DAY);
}

/* The stamp a record carries: when it was sealed, and the first bytes of the hash that seals
 * it. Short enough to read aloud, long enough to tell two records apart. */
const sealOf = (e) =>
  `${new Date(e.at).toLocaleDateString([], { day: '2-digit', month: 'short' })} · ${clock(e.at)} · ${(e.hash || '').slice(0, 8).toUpperCase() || '—'}`;

const Field = (props) => <input {...props} onKeyDown={(ev) => ev.stopPropagation()} />;

export default function Research() {
  const [log, setLog] = useState([]);
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null); // {id|null, values}
  const [broken, setBroken] = useState(-1);
  const [note, setNote] = useState('');
  const [stamped, setStamped] = useState('');
  const clip = useRef(null);

  useEffect(() => {
    bridge.store.get('research', 'log', []).then((l) => setLog(Array.isArray(l) ? l : []));
    return bridge.onClipboard((l) => { clip.current = Array.isArray(l) ? l[0] : null; });
  }, []);

  // checked against what is on screen whenever it changes: a check you have to ask for is a
  // check nobody runs
  useEffect(() => { firstBreak(log).then(setBroken); }, [log]);

  const save = useCallback(async (next) => {
    setLog(next);
    await bridge.store.set('research', 'log', next);
  }, []);

  const rows = useMemo(() => {
    const all = current(log);
    const needle = q.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((e) => FIELDS.some((f) => (e[f] || '').toLowerCase().includes(needle)));
  }, [log, q]);

  /* Grouped by the day they were taken. The groups are built from the list after searching, so
   * a day with nothing matching simply is not there. */
  const days = useMemo(() => {
    const out = [];
    for (const e of rows) {
      const key = new Date(e.at).toDateString();
      const last = out.at(-1);
      if (last && last.key === key) last.items.push(e);
      else out.push({ key, label: dayLabel(e.at), items: [e] });
    }
    return out;
  }, [rows]);

  const commit = async () => {
    const v = editing.values;
    if (!(v.decision || '').trim()) { setNote('A record needs a decision'); setTimeout(() => setNote(''), 2400); return; }
    const next = editing.id ? await revise(log, editing.id, v) : await append(log, v);
    await save(next);
    setEditing(null);
    setStamped(next.at(-1).id);
    setTimeout(() => setStamped(''), 1400);
  };

  const grab = async (from) => {
    const v = from === 'clip'
      ? String(clip.current?.text || '').trim().replace(/\s+/g, ' ').slice(0, 300)
      : (await bridge.shelf.list())?.[0]?.name || '';
    if (!v) { setNote(from === 'clip' ? 'Nothing in the clipboard' : 'Nothing on the shelf'); setTimeout(() => setNote(''), 2400); return; }
    setEditing((s) => ({ ...s, values: { ...s.values, evidence: `${v} · ${clock(Date.now())}` } }));
  };

  const exportCsv = async () => {
    const path = await bridge.exportText(`research-decisions-${new Date().toISOString().slice(0, 10)}`, toCsv(log));
    /* Written to Downloads and then shown there. A file that appears silently in a folder
     * nobody opened is a file the person thinks never saved. */
    if (path) bridge.shelf.reveal(path);
    setNote(path ? 'Saved to Downloads' : 'Could not save');
    setTimeout(() => setNote(''), 3200);
  };

  /* ---------------- the sheet ---------------- */
  if (editing) {
    const v = editing.values;
    const set = (k) => (ev) => setEditing((s) => ({ ...s, values: { ...s.values, [k]: ev.target.value } }));
    const past = editing.id ? history(log, log.find((x) => x.id === editing.id)?.of || editing.id) : [];
    return (
      <div className="flex h-full w-full flex-col gap-2">
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => setEditing(null)} aria-label="Back to the records"
            className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-ctl bg-s1 text-ink-3 transition-colors hover:bg-s1-hi hover:text-white">
            <ChevronLeft size={15} strokeWidth={2.2} />
          </button>
          <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">
            {editing.id ? 'Revise record' : 'New record'}
          </p>
          {editing.id && (
            <span className="shrink-0 text-[9.5px] uppercase tracking-[0.12em] text-ink-3">
              revision {past.length}
            </span>
          )}
          <button type="button" onClick={commit}
            className="h-[26px] shrink-0 rounded-ctl bg-accent px-3 text-[11.5px] font-semibold text-[#07121c] transition-opacity hover:opacity-90">
            Save
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
          <Field
            autoFocus
            value={v.decision || ''}
            onChange={set('decision')}
            dir="auto"
            placeholder={HINT.decision}
            className="h-[34px] shrink-0 rounded-card bg-s1 px-3 text-[13px] font-semibold text-white outline-none placeholder:font-normal placeholder:text-ink-3 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/40"
          />
          {FIELDS.filter((f) => f !== 'decision').map((f) => (
            <div key={f} className="flex shrink-0 items-center gap-2 rounded-card bg-s1 px-3 py-1.5">
              <span className="w-[62px] shrink-0 text-[9.5px] uppercase tracking-[0.12em] text-ink-3">{LABEL[f]}</span>
              <Field
                value={v[f] || ''}
                onChange={set(f)}
                dir="auto"
                placeholder={HINT[f]}
                className="min-w-0 flex-1 bg-transparent text-[12px] text-ink-2 outline-none placeholder:text-ink-3/70"
              />
              {f === 'evidence' && (
                <>
                  <button type="button" onClick={() => grab('clip')} aria-label="Attach what is in the clipboard"
                    className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-md text-ink-3 transition-colors hover:text-white">
                    <ClipboardPaste size={13} strokeWidth={2} />
                  </button>
                  <button type="button" onClick={() => grab('shelf')} aria-label="Attach the last file on the shelf"
                    className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-md text-ink-3 transition-colors hover:text-white">
                    <FileStack size={13} strokeWidth={2} />
                  </button>
                </>
              )}
            </div>
          ))}

          {past.length > 1 && (
            <div className="shrink-0 rounded-card bg-s1 px-3 py-2">
              <p className="mb-1 text-[9.5px] uppercase tracking-[0.12em] text-ink-3">Earlier wording</p>
              {past.slice(0, -1).map((h) => (
                <p key={h.id} className="truncate text-[11px] text-ink-3" dir="auto">
                  <span className="tabular-nums text-gold/70">{clock(h.at)}</span> · {h.decision || '—'}
                </p>
              ))}
            </div>
          )}
        </div>

        {/* the seal: when it was written, and the fingerprint that moment left */}
        <div className="flex shrink-0 items-center gap-2 border-t border-gold/20 pt-1.5">
          <span className="text-[9.5px] uppercase tracking-[0.18em] text-gold/80 tabular-nums">
            {editing.id ? sealOf(log.find((x) => x.id === editing.id)) : 'Sealed when you save'}
          </span>
          <span className="ms-auto text-[10px] text-ink-3">{note}</span>
        </div>
      </div>
    );
  }

  /* ---------------- the records ---------------- */
  return (
    <div className="flex h-full w-full flex-col gap-1.5">
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="flex h-[26px] min-w-0 flex-1 items-center gap-1.5 rounded-ctl bg-s1 px-2.5">
          <Search size={12} strokeWidth={2.2} className="shrink-0 text-ink-3" />
          <Field
            value={q}
            onChange={(e) => setQ(e.target.value)}
            dir="auto"
            placeholder="Search your decisions"
            className="min-w-0 flex-1 bg-transparent text-[11.5px] text-white outline-none placeholder:text-ink-3"
          />
        </div>
        <button type="button" onClick={exportCsv} disabled={log.length === 0} aria-label="Export as a spreadsheet"
          className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-ctl bg-s1 text-ink-3 transition-colors hover:bg-s1-hi hover:text-white disabled:opacity-40">
          <ArrowDownToLine size={13} strokeWidth={2.2} />
        </button>
        <button type="button" onClick={() => setEditing({ id: null, values: {} })}
          className="flex h-[26px] shrink-0 items-center gap-1 rounded-ctl bg-accent px-2.5 text-[11.5px] font-semibold text-[#07121c] transition-opacity hover:opacity-90">
          <Plus size={13} strokeWidth={2.6} /> New
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
        {rows.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 px-8 text-center">
            <p className="text-[11.5px] text-ink-2">{q ? 'No record says that' : 'No records yet'}</p>
            <p className="text-[10px] leading-relaxed text-ink-3">
              {q
                ? 'Try the wording you would have used at the time.'
                : 'Write the decision the moment you take it. In two months the files will still say what you changed; only this will say why.'}
            </p>
          </div>
        ) : days.map((d) => (
          <div key={d.key} className="shrink-0">
            <p className="mb-0.5 ps-0.5 text-[9px] uppercase tracking-[0.14em] text-ink-3">{d.label}</p>
            {/* the notebook margin: one rule the whole day hangs off */}
            <div className="flex flex-col gap-px border-s border-white/10 ps-2.5">
              {d.items.map((e) => {
                const gaps = missing(e).length;
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => setEditing({ id: e.id, values: Object.fromEntries(FIELDS.map((f) => [f, e[f] || ''])) })}
                    className={`group flex w-full items-baseline gap-2 rounded-ctl px-2 py-1 text-start transition-colors hover:bg-s1 ${stamped === e.id ? 'bg-gold/10' : ''}`}
                  >
                    <span className="shrink-0 text-[10.5px] tabular-nums tracking-wide text-gold/75">{clock(e.at)}</span>
                    <span className="min-w-0 flex-1 truncate text-[11.5px] text-white" dir="auto">{e.decision || '—'}</span>
                    {e.rev > 0 && <span className="shrink-0 text-[9px] uppercase tracking-wider text-ink-3">rev {e.rev}</span>}
                    {gaps > 0 && (
                      <span className="shrink-0 rounded-full bg-s2 px-1.5 py-px text-[9px] text-ink-3">{gaps}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* The state of the chain, kept to one quiet line -- until it is not quiet, which is the
          only time it needs to take any room. */}
      {log.length > 0 && (
        <div className={`flex shrink-0 items-center gap-1.5 px-0.5 text-[9.5px] ${broken === -1 ? 'text-ink-3' : 'text-bad'}`}>
          {broken === -1 ? <ShieldCheck size={10} strokeWidth={2.2} /> : <AlertTriangle size={10} strokeWidth={2.2} />}
          <span className="truncate">
            {broken === -1
              ? `${current(log).length} record${current(log).length === 1 ? '' : 's'} · unaltered since written`
              : 'A record no longer matches its seal — it was changed after it was written'}
          </span>
          {note && <span className="ms-auto shrink-0 text-ink-3">{note}</span>}
        </div>
      )}
    </div>
  );
}
