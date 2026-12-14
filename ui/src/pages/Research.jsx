/* Research Memory, on the island.
 *
 * Reading only, and deliberately. The island is a notch: its window is created WS_EX_NOACTIVATE
 * so that touching it never takes the keyboard away from whatever the person is working in. That
 * is right for a notch and makes writing impossible, so the record is written in the Research
 * Memory window (Ctrl+Alt+R) and what the panel does is the other half of the job -- showing, at
 * a glance, that the log is intact and what was last decided, and getting out of the way.
 *
 * The list is a lab notebook's margin: records hang off the day they were taken, under one
 * hairline, because "the week we changed the incubation" is how anybody looks for one of these
 * again. The one warm thing is the time, in the gold this app already keeps for times.
 */
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, PenLine, Search, ShieldCheck } from 'lucide-react';

import bridge from '../lib/nova';
import { current, firstBreak, missing } from '../lib/decisions';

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

export default function Research() {
  const [log, setLog] = useState([]);
  const [q, setQ] = useState('');
  const [broken, setBroken] = useState(-1);

  // the window writes; this reads, and re-reads whenever the panel comes back into view
  useEffect(() => {
    const read = () => Promise.resolve(bridge.store.get('research', 'log', []))
      .then((l) => setLog(Array.isArray(l) ? l : []));
    read();
    const on = () => document.visibilityState === 'visible' && read();
    document.addEventListener('visibilitychange', on);
    const t = setInterval(read, 4000);
    return () => { document.removeEventListener('visibilitychange', on); clearInterval(t); };
  }, []);

  useEffect(() => { firstBreak(log).then(setBroken); }, [log]);

  const days = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = current(log).filter((e) => {
      if (!needle) return true;
      return ['activity', 'decision', 'reason', 'evidence', 'impact']
        .map((f) => e[f] || '').join(' ').toLowerCase().includes(needle);
    });
    const out = [];
    for (const e of rows) {
      const label = dayLabel(e.at);
      if (out.at(-1)?.label !== label) out.push({ label, items: [] });
      out.at(-1).items.push(e);
    }
    return out;
  }, [log, q]);

  const open = () => bridge.researchOpen();

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex shrink-0 items-center gap-2">
        <div className="relative flex-1">
          <Search size={13} strokeWidth={2.2}
            className="pointer-events-none absolute inset-y-0 start-2.5 my-auto text-ink-3" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder="Search your decisions"
            className="h-[26px] w-full rounded-ctl bg-s1 ps-7 pe-2.5 text-[11.5px] text-ink placeholder:text-ink-3 focus:outline-none"
          />
        </div>
        <button type="button" onClick={open}
          className="flex h-[26px] shrink-0 items-center gap-1 rounded-ctl bg-accent px-2.5 text-[11.5px] font-semibold text-[#07121c] transition-opacity hover:opacity-90">
          <PenLine size={12} strokeWidth={2.6} /> Write
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
        {log.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-1 px-5 text-center">
            <p className="text-[12px] text-ink-2">No records yet</p>
            <p className="text-[10.5px] leading-relaxed text-ink-3">
              Write the decision the moment you take it. In two months the files will still say
              what you changed; only this will say why.
            </p>
            <button type="button" onClick={open}
              className="mt-1.5 rounded-ctl bg-s1 px-3 py-1 text-[11px] font-semibold text-ink-2 transition-colors hover:bg-s1-hi hover:text-white">
              Open the window &middot; Ctrl+Alt+R
            </button>
          </div>
        )}

        {days.length === 0 && log.length > 0 && (
          <p className="px-0.5 pt-2 text-[11px] text-ink-3">No record says that.</p>
        )}

        {days.map((d) => (
          <div key={d.label}>
            <p className="mb-0.5 ps-0.5 text-[9px] uppercase tracking-[0.14em] text-ink-3">{d.label}</p>
            <div className="flex flex-col gap-px border-s border-white/10 ps-2.5">
              {d.items.map((e) => {
                const gaps = missing(e).length;
                return (
                  <button key={e.id} type="button" onClick={open}
                    className="flex items-baseline gap-2 rounded-ctl px-2 py-1 text-start transition-colors hover:bg-s1">
                    <span className="shrink-0 text-[11px] tabular-nums tracking-[0.04em] text-gold/75">{clock(e.at)}</span>
                    <span dir="auto" className="min-w-0 flex-1 truncate text-[12px] text-ink">
                      {e.decision || '(no decision written)'}
                    </span>
                    {e.rev > 0 && <span className="shrink-0 text-[10px] text-ink-3">rev {e.rev}</span>}
                    {(e.shots || []).length > 0 && <i className="h-1.5 w-1.5 shrink-0 rounded-sm bg-ink-3" />}
                    {gaps > 0 && (
                      <span title={`${gaps} of the six still unanswered`}
                        className="shrink-0 rounded-full bg-s2 px-1.5 text-[10px] text-ink-3">{gaps}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {log.length > 0 && (
        <div className={`flex shrink-0 items-center gap-1.5 px-0.5 text-[9.5px] ${broken === -1 ? 'text-ink-3' : 'text-bad'}`}>
          {broken === -1 ? <ShieldCheck size={10} strokeWidth={2.2} /> : <AlertTriangle size={10} strokeWidth={2.2} />}
          <span className="truncate">
            {broken === -1
              ? `${current(log).length} record${current(log).length === 1 ? '' : 's'} · unaltered since written`
              : 'A record no longer matches its seal — it was changed after it was written'}
          </span>
        </div>
      )}
    </div>
  );
}
