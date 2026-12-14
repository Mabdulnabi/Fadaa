import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowDownToLine, ClipboardPaste, FileStack, History, Plus, ShieldCheck, X } from 'lucide-react';
import bridge from '../lib/nova';
import { COLUMNS, FIELDS, append, current, firstBreak, history, missing, revise, toCsv } from '../lib/decisions';

/* Research Memory, on the island.
 *
 * The reasoning behind the shape of the data is in lib/decisions.js. What matters here is that
 * writing one down costs a sentence: the box takes the decision and nothing else, and the other
 * five columns are offered afterwards as things the entry is missing. A form with six fields in
 * it would be filled in on Friday from memory, which is the problem it is supposed to solve.
 */

const LABEL = {
  activity: 'Research activity',
  decision: 'Decision',
  reason: 'Reason',
  evidence: 'Evidence',
  impact: 'Impact',
};

const HINT = {
  activity: 'Which experiment, sample set or stage?',
  reason: 'A pilot result, a measurement problem, a supervisor, a paper?',
  evidence: 'What backs it: a reading, a reference, a lab note',
  impact: 'What it changes: the design, the sample count, the analysis',
};

const when = (ms) => new Date(ms).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function Research() {
  const [log, setLog] = useState([]);
  const [text, setText] = useState('');
  const [open, setOpen] = useState('');       // the decision whose detail is showing
  const [filling, setFilling] = useState(''); // which column is being filled in
  const [draft, setDraft] = useState('');
  const [broken, setBroken] = useState(-1);
  const [saved, setSaved] = useState('');
  const box = useRef(null);

  const clip = useRef(null);

  useEffect(() => {
    bridge.store.get('research', 'log', []).then((l) => setLog(Array.isArray(l) ? l : []));
    // the clipboard arrives as a feed, not an answer: the newest entry is kept for the button
    const off = bridge.onClipboard((l) => { clip.current = Array.isArray(l) ? l[0] : null; });
    return off;
  }, []);

  /* The chain is checked against what is on screen every time it changes, not on a button. A
   * check you have to ask for is a check nobody runs. */
  useEffect(() => { firstBreak(log).then(setBroken); }, [log]);

  const save = useCallback(async (next) => {
    setLog(next);
    await bridge.store.set('research', 'log', next);
  }, []);

  const rows = useMemo(() => current(log), [log]);

  const add = async () => {
    const t = text.trim();
    if (!t) return;
    const next = await append(log, { decision: t });
    setText('');
    await save(next);
    setOpen(next.at(-1).id);
  };

  const fill = async (id, field) => {
    const v = draft.trim();
    setFilling('');
    setDraft('');
    if (!v) return;
    await save(await revise(log, id, { [field]: v }));
  };

  /* Evidence you have to go and find is evidence that gets described instead of attached. The
   * island is already holding what you were last looking at, so it is offered here: whatever is
   * in the clipboard, and the last thing put on the shelf. */
  const grab = async (id, from) => {
    let v = '';
    if (from === 'clip') {
      v = String(clip.current?.text || '').trim().replace(/\s+/g, ' ').slice(0, 300);
    } else {
      const s = await bridge.shelf?.list?.();
      const top = Array.isArray(s) ? s[0] : null;
      v = top?.name || top?.path || '';
    }
    if (!v) return;
    await save(await revise(log, id, { evidence: `${v}  — ${when(Date.now())}` }));
  };

  const exportCsv = async () => {
    const name = `research-decisions-${new Date().toISOString().slice(0, 10)}.csv`;
    const path = await bridge.exportText(name, toCsv(log));
    setSaved(path ? `Saved ${name}` : 'Could not save');
    setTimeout(() => setSaved(''), 2600);
  };

  return (
    <div className="flex h-full w-full flex-col gap-1.5">
      {/* one box, one sentence: the decision. The rest is asked for afterwards. */}
      <div className="flex shrink-0 items-center gap-1.5">
        <input
          ref={box}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          dir="auto"
          placeholder="What did you decide? (e.g. raised the temperature 25 → 30°C)"
          className="h-[26px] min-w-0 flex-1 rounded-ctl bg-s1 px-2.5 text-[11.5px] text-white placeholder:text-ink-3 focus:outline-none focus:ring-1 focus:ring-mic"
        />
        <button
          type="button"
          onClick={add}
          aria-label="Log this decision"
          className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-ctl bg-s1 text-ink-2 transition-colors hover:bg-s1-hi hover:text-white"
        >
          <Plus size={14} strokeWidth={2.4} />
        </button>
      </div>

      {/* the chain: quiet when it holds, loud when it does not */}
      {rows.length > 0 && (
        <div className={`flex shrink-0 items-center gap-1.5 rounded-ctl px-2 py-1 text-[10px] ${broken === -1 ? 'bg-s1 text-ink-3' : 'bg-bad/15 text-bad'}`}>
          {broken === -1 ? <ShieldCheck size={11} strokeWidth={2.2} /> : <AlertTriangle size={11} strokeWidth={2.2} />}
          <span>
            {broken === -1
              ? `${rows.length} decision${rows.length === 1 ? '' : 's'} · the log has not been altered since it was written`
              : 'An entry no longer matches its own record — it was changed after it was written'}
          </span>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-1">
        {rows.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 px-6 text-center text-ink-3">
            <History size={18} strokeWidth={1.6} />
            <p className="text-[11.5px]">Nothing logged yet</p>
            <p className="text-[10px] leading-relaxed">
              Write the decision the moment you take it. Two months from now the files will still say
              what you changed; only this will say why.
            </p>
          </div>
        ) : rows.map((e) => {
          const gaps = missing(e);
          const showing = open === e.id;
          return (
            <div key={e.id} className="shrink-0 rounded-ctl bg-s1 px-2 py-1.5">
              <button
                type="button"
                onClick={() => setOpen(showing ? '' : e.id)}
                className="flex w-full items-start gap-2 text-start"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11.5px] text-white" dir="auto">{e.decision || '—'}</p>
                  <p className="truncate text-[10px] text-ink-3">
                    {when(e.at)}
                    {e.rev > 0 && ` · revised ${e.rev}×`}
                    {e.activity && ` · ${e.activity}`}
                  </p>
                </div>
                {gaps.length > 0 && (
                  <span className="mt-0.5 shrink-0 rounded-full bg-s2 px-1.5 py-0.5 text-[9.5px] text-ink-3">
                    {gaps.length} to fill
                  </span>
                )}
              </button>

              {showing && (
                <div className="mt-1.5 flex flex-col gap-1 border-t border-white/5 pt-1.5">
                  {FIELDS.filter((f) => f !== 'decision').map((f) => (
                    <div key={f} className="flex items-start gap-1.5">
                      <span className="mt-0.5 w-[88px] shrink-0 text-[9.5px] uppercase tracking-wide text-ink-3">{LABEL[f]}</span>
                      {filling === `${e.id}:${f}` ? (
                        <input
                          autoFocus
                          value={draft}
                          onChange={(ev) => setDraft(ev.target.value)}
                          onKeyDown={(ev) => { if (ev.key === 'Enter') fill(e.id, f); if (ev.key === 'Escape') setFilling(''); }}
                          onBlur={() => fill(e.id, f)}
                          dir="auto"
                          placeholder={HINT[f]}
                          className="h-[22px] min-w-0 flex-1 rounded-md bg-s2 px-2 text-[11px] text-white placeholder:text-ink-3 focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => { setFilling(`${e.id}:${f}`); setDraft(e[f] || ''); }}
                          className="min-w-0 flex-1 text-start text-[11px] text-ink-2 hover:text-white"
                          dir="auto"
                        >
                          {e[f] || <span className="text-ink-3">{HINT[f]}</span>}
                        </button>
                      )}
                      {f === 'evidence' && (
                        <>
                          <button type="button" onClick={() => grab(e.id, 'clip')} aria-label="Attach what is in the clipboard"
                            className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-md text-ink-3 hover:text-white">
                            <ClipboardPaste size={12} strokeWidth={2} />
                          </button>
                          <button type="button" onClick={() => grab(e.id, 'shelf')} aria-label="Attach the last file on the shelf"
                            className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-md text-ink-3 hover:text-white">
                            <FileStack size={12} strokeWidth={2} />
                          </button>
                        </>
                      )}
                    </div>
                  ))}

                  {e.rev > 0 && (
                    <div className="mt-0.5 border-t border-white/5 pt-1">
                      <p className="mb-0.5 text-[9.5px] uppercase tracking-wide text-ink-3">What it said before</p>
                      {history(log, e.of || e.id).slice(0, -1).map((h) => (
                        <p key={h.id} className="truncate text-[10px] text-ink-3" dir="auto">
                          {when(h.at)} · {h.decision || '—'}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={exportCsv}
        disabled={rows.length === 0}
        className="flex h-[26px] shrink-0 items-center justify-center gap-1.5 rounded-ctl bg-s1 text-[11.5px] font-semibold text-ink-3 transition-colors hover:bg-s1-hi hover:text-white disabled:opacity-40"
      >
        <ArrowDownToLine size={13} strokeWidth={2.2} />
        {saved || 'Export as a spreadsheet'}
      </button>
    </div>
  );
}
