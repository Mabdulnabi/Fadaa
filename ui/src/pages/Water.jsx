import { useEffect, useState } from 'react';
import { Droplets, Minus, Plus } from 'lucide-react';

/* The day's water.
 *
 * views/water.js owns the count, the day rollover and the goal — it is the thing that nags you,
 * so it has to know. This page shows that state and asks it to change, through the same
 * `waterState` / `logWater` / `waterSet` that the classic page uses. Two counters would mean
 * this page could say seven while the reminder thought five, and the one that interrupts you
 * would be the one that was wrong.
 *
 * Adding a glass goes through `logWater()` and not through `waterSet(n + 1)`, because that is
 * the path the reminder's own "I drank" button takes: the toast and the celebration at the goal
 * come with it. Taking one back does not go through it — undoing a mistake should not throw
 * confetti. */

const read = () => {
  const s = window.waterState?.();
  return { n: s?.n ?? 0, goal: s?.goal ?? 8, everyMin: s?.everyMin ?? 60 };
};

export default function Water() {
  const [w, setW] = useState(read);

  useEffect(() => {
    const sync = () => setW(read());
    window.addEventListener('island:water', sync);
    window.addEventListener('island:features', sync);
    sync();
    return () => {
      window.removeEventListener('island:water', sync);
      window.removeEventListener('island:features', sync);
    };
  }, []);

  const { n, goal, everyMin } = w;
  const pct = Math.max(0, Math.min(100, Math.round((n / Math.max(1, goal)) * 100)));
  const done = n >= goal;

  return (
    <div className="flex h-full w-full items-center gap-4">
      {/* The tube is the point of the page: a number tells you where you are, a column tells
          you at a glance how much of the day is left to drink. */}
      <div className="relative h-full w-[46px] shrink-0 overflow-hidden rounded-card bg-s1">
        <div
          className={`absolute inset-x-0 bottom-0 transition-[height] duration-500 ease-out ${done ? 'bg-ok/30' : 'bg-accent/30'}`}
          style={{ height: `${pct}%` }}
        />
        <div className="absolute inset-0 grid place-items-center">
          <b className="text-[13px] font-semibold tabular-nums text-white">{pct}%</b>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="flex items-baseline gap-2">
          <b className="text-[30px] font-semibold leading-none tabular-nums text-white">{n}</b>
          <span className="truncate text-[12px] text-ink-3">
            {done ? `goal reached · ${goal} glasses` : `of ${goal} glasses · one every ${everyMin} min`}
          </span>
        </div>

        {/* one pip a glass — what you have drunk, and what the day still asks for */}
        <div className="flex flex-wrap gap-1">
          {Array.from({ length: Math.max(goal, n) }, (_, i) => (
            <i
              key={i}
              className={`h-1.5 w-4 rounded-full ${i < n ? (done ? 'bg-ok' : 'bg-accent') : 'bg-s2'}`}
            />
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => { window.logWater?.(); setW(read()); }}
            className="flex h-[30px] flex-1 items-center justify-center gap-2 rounded-ctl bg-accent/20 text-[12.5px] font-semibold text-accent transition-colors hover:bg-accent/30"
          >
            <Droplets size={14} strokeWidth={2.2} />
            <Plus size={12} strokeWidth={3} />
            Drink
          </button>
          <button
            type="button"
            disabled={n <= 0}
            aria-label="Take one back"
            onClick={() => { window.waterSet?.(read().n - 1); setW(read()); }}
            className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-ctl bg-s1 text-ink-3 transition-colors hover:bg-s1-hi hover:text-white disabled:pointer-events-none disabled:opacity-35"
          >
            <Minus size={14} strokeWidth={2.4} />
          </button>
        </div>
      </div>
    </div>
  );
}
