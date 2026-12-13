import { useEffect, useRef, useState } from 'react';
import { Music, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import bridge from '../lib/nova';
import Slider from '../ui/Slider';

/* What is playing, and the controls for it.
 *
 * Two things here are not as simple as they look.
 *
 * The position. The feed arrives every half second or so, which is nowhere near often enough for
 * a bar that has to look like it is moving. So the reported position is treated as a reading at
 * a moment — `pos` paired with the clock time it arrived — and the bar is drawn from that plus
 * however long ago that was. The same trick renderer.js uses, for the same reason.
 *
 * The play button. Players take around half a second to report that they started, and a button
 * that stays on "play" for half a second after you pressed it reads as a button that did not
 * work — so you press it again, and now you have paused it. It shows the new state at once and
 * holds that until the player agrees or two seconds pass. */

const HOLD_MS = 2000;

const fmt = (s) => {
  if (!(s > 0)) return '0:00';
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

export default function NowPlaying() {
  const [m, setM] = useState(null);
  const [now, setNow] = useState(0);
  const at = useRef(0);
  const lock = useRef(null);
  const [seek, setSeek] = useState(null); // non-null while a thumb is down on the bar

  useEffect(() => {
    const off = bridge.onMedia((next) => {
      if (!next || next.error) return;
      at.current = performance.now();
      const l = lock.current;
      if (l && Date.now() < l.until && next.has && next.playing !== l.playing) {
        setM({ ...next, playing: l.playing });
      } else {
        if (l && next.playing === l.playing) lock.current = null;
        setM(next);
      }
    });
    // ~8fps: enough that the bar reads as moving, few enough that an idle island is idle
    const t = setInterval(() => setNow(performance.now()), 120);
    return () => { off(); clearInterval(t); };
  }, []);

  if (!m?.has) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-ink-3">
        <Music size={22} strokeWidth={1.8} />
        <p className="text-[12px]">Nothing is playing</p>
      </div>
    );
  }

  const dur = m.dur || 0;
  const live = Math.min(dur, (m.pos || 0) + (m.playing ? (now - at.current) / 1000 : 0));
  const pos = seek != null ? seek * dur : live;

  const cmd = (c) => {
    if (c === 'toggle') {
      lock.current = { playing: !m.playing, until: Date.now() + HOLD_MS };
      setM((s) => ({ ...s, playing: !s.playing }));
    }
    bridge.mediaCmd(c);
  };

  return (
    <div className="flex h-full w-full items-center gap-4">
      {/* The art is the one place colour comes from on this page, so it is given real size. */}
      <div className="h-[104px] w-[104px] shrink-0 overflow-hidden rounded-card bg-s1 ring-1 ring-inset ring-white/10">
        {m.thumb ? (
          <img src={`data:image/png;base64,${m.thumb}`} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full w-full place-items-center text-ink-3">
            <Music size={26} strokeWidth={1.6} />
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold text-white" dir="auto">{m.title || 'Unknown'}</p>
          <p className="truncate text-[12px] text-ink-3" dir="auto">{m.artist || m.album || m.app || ''}</p>
        </div>

        {dur > 0 && (
          <div className="flex flex-col gap-1">
            <Slider
              value={dur ? pos / dur : 0}
              onChange={setSeek}
              onCommit={(v) => { bridge.mediaCmd(`seek ${(v * dur).toFixed(1)}`); setSeek(null); }}
              bare
              label="Seek"
            />
            <div className="flex justify-between text-[10.5px] tabular-nums text-ink-3">
              <span>{fmt(pos)}</span>
              {/* time left, not total: the question while something is playing is how much is
                  left, and the total never changes so it tells you nothing twice */}
              <span>-{fmt(dur - pos)}</span>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2">
          <Tr icon={SkipBack} label="Previous" onClick={() => cmd('prev')} />
          <button
            type="button"
            aria-label={m.playing ? 'Pause' : 'Play'}
            onClick={() => cmd('toggle')}
            className="grid h-10 w-10 place-items-center rounded-full bg-white text-black transition-transform active:scale-90"
          >
            {m.playing
              ? <Pause size={17} strokeWidth={2.4} fill="currentColor" />
              : <Play size={17} strokeWidth={2.4} fill="currentColor" className="ms-0.5" />}
          </button>
          <Tr icon={SkipForward} label="Next" onClick={() => cmd('next')} />
        </div>
      </div>
    </div>
  );
}

function Tr({ icon: Icon, label, onClick }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid h-9 w-9 place-items-center rounded-full bg-chrome text-ink-2 transition-colors hover:bg-chrome-hi hover:text-white"
    >
      <Icon size={16} strokeWidth={2} />
    </button>
  );
}
