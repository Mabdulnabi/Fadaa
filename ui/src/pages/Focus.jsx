import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, Target } from 'lucide-react';

/* The timer, and the focus sessions built on it.
 *
 * None of this is owned here. renderer.js runs the clock, the phase changes, the break that
 * starts by itself and the long one after every fourth round — and the rule that keeps
 * reminders quiet while a focus session is running. This page reads `islandTimer()` and acts
 * through the same buttons the classic tab uses, so a session started here is the same session,
 * with the same scene and the same toasts.
 *
 * It matters more here than anywhere else that there is only one timer: a second one would be a
 * second opinion about whether you are focusing, and the one deciding whether to interrupt you
 * would be the other one. */

const MINUTES = [5, 10, 15, 25, 45];
const RING = 2 * Math.PI * 42;

const read = () => window.islandTimer?.() ?? { total: 0, remaining: 0, running: false, phase: null, round: 0, started: false };

const fmt = (s) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

export default function Focus() {
  const [t, setT] = useState(read);

  useEffect(() => {
    const sync = () => setT(read());
    window.addEventListener('island:timer', sync);
    sync();
    /* The event comes from renderer.js's own draw, which only runs while something is moving.
       This second-by-second read is what keeps the digits honest when nothing is: a timer
       sitting paused still has to show the right number when you open the page. */
    const tick = setInterval(sync, 1000);
    return () => { window.removeEventListener('island:timer', sync); clearInterval(tick); };
  }, []);

  const left = t.total ? t.remaining / t.total : 0;
  const state = t.running
    ? (t.phase === 'focus' ? `Focus ${t.round + 1}` : t.phase === 'break' ? 'Break' : 'Running')
    : t.started ? 'Paused' : t.total ? 'Ready' : 'Pick a time';

  return (
    <div className="flex h-full w-full items-center gap-5">
      <div className="relative h-[104px] w-[104px] shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r="42" fill="none" strokeWidth="6" className="stroke-s2" />
          <circle
            cx="50" cy="50" r="42" fill="none" strokeWidth="6" strokeLinecap="round"
            className={t.phase === 'break' ? 'stroke-ok' : 'stroke-accent'}
            style={{ strokeDasharray: RING, strokeDashoffset: RING * (1 - left), transition: 'stroke-dashoffset .9s linear' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <b className="text-[21px] font-semibold leading-none tabular-nums text-white">{fmt(t.remaining)}</b>
          <span className="mt-1 text-[10px] text-ink-3">{state}</span>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex gap-1.5">
          {MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => window.islandTimerSet?.(m)}
              className={[
                'h-[27px] flex-1 rounded-ctl text-[12px] font-semibold tabular-nums transition-colors',
                !t.phase && t.total === m * 60 ? 'bg-accent/20 text-accent' : 'bg-s1 text-ink-2 hover:bg-s1-hi',
              ].join(' ')}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => window.islandTimerToggle?.()}
            className="flex h-[30px] flex-1 items-center justify-center gap-2 rounded-ctl bg-white text-[12.5px] font-semibold text-black transition-transform active:scale-[.97]"
          >
            {t.running ? <Pause size={13} strokeWidth={2.6} fill="currentColor" /> : <Play size={13} strokeWidth={2.6} fill="currentColor" />}
            {t.running ? 'Pause' : t.started ? 'Resume' : 'Start'}
          </button>
          {/* A focus session is not just a 25-minute timer — it is the round counter, the break
              that follows, and the quiet. So it gets its own control rather than being the 25
              above with a different name. */}
          <button
            type="button"
            onClick={() => window.islandTimerFocus?.()}
            disabled={!!t.phase}
            className={[
              'flex h-[30px] items-center gap-2 rounded-ctl px-3 text-[12.5px] font-semibold transition-colors disabled:pointer-events-none disabled:opacity-40',
              t.phase ? 'bg-accent/20 text-accent' : 'bg-s1 text-ink-2 hover:bg-s1-hi hover:text-white',
            ].join(' ')}
          >
            <Target size={13} strokeWidth={2.2} />
            Focus
          </button>
          <button
            type="button"
            aria-label="Reset"
            disabled={!t.total}
            onClick={() => window.islandTimerReset?.()}
            className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-ctl bg-s1 text-ink-3 transition-colors hover:bg-s1-hi hover:text-white disabled:pointer-events-none disabled:opacity-35"
          >
            <RotateCcw size={13} strokeWidth={2.2} />
          </button>
        </div>

        {/* one pip a completed round, so a run of sessions is visible without a number */}
        {t.round > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] text-ink-3">Done today</span>
            <div className="flex gap-1">
              {Array.from({ length: Math.min(t.round, 12) }, (_, i) => (
                <i key={i} className="h-1.5 w-1.5 rounded-full bg-accent" />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
