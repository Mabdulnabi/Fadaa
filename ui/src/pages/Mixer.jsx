import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import bridge from '../lib/nova';

/* One slider an app, the way Windows' own mixer works.
 *
 * The list is polled, not pushed: Windows has no event for "an app started playing", and
 * walking the session list is cheap. It is polled only while this page is on screen — a mixer
 * nobody is looking at has nothing to say, and the walk COM-activates the audio endpoint.
 *
 * The hold is the part worth reading. A drag is answered immediately, and for `HOLD_MS` after
 * it the page's own value wins over whatever the poll reports. Without that, a poll that was
 * already in flight when you let go lands a moment later with the old level and the slider
 * jumps back under your hand — which looks exactly like the app refusing to be turned down. */

const POLL_MS = 1200;
const HOLD_MS = 900;
const pct = (v) => Math.round(Math.max(0, Math.min(1, v)) * 100);

export default function Mixer() {
  const [rows, setRows] = useState([]);
  const held = useRef(new Map()); // pid -> { vol, muted, until }
  const dragging = useRef(false);

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      if (!alive || dragging.current) return;
      const list = await bridge.mixer.list();
      if (!alive || dragging.current) return;
      const now = Date.now();
      setRows((Array.isArray(list) ? list : []).map((r) => {
        const mine = held.current.get(r.pid);
        return mine && mine.until > now ? { ...r, vol: mine.vol, muted: mine.muted } : r;
      }));
    };
    refresh();
    const t = setInterval(refresh, POLL_MS);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const hold = (r, patch) => {
    held.current.set(r.pid, { vol: r.vol, muted: r.muted, ...patch, until: Date.now() + HOLD_MS });
    setRows((list) => list.map((x) => (x.pid === r.pid ? { ...x, ...patch } : x)));
  };

  if (!rows.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-ink-3">
        <Volume2 size={20} strokeWidth={1.8} />
        <p className="text-[11.5px]">No app is playing sound right now</p>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col gap-1.5 overflow-y-auto">
      {rows.map((r) => (
        <Row key={r.pid} r={r} hold={hold} dragging={dragging} />
      ))}
    </div>
  );
}

function Row({ r, hold, dragging }) {
  const track = useRef(null);

  const levelAt = (clientX) => {
    const box = track.current?.getBoundingClientRect();
    if (!box?.width) return null;
    const rtl = getComputedStyle(track.current).direction === 'rtl';
    const t = (clientX - box.left) / box.width;
    return Math.max(0, Math.min(1, rtl ? 1 - t : t));
  };

  const move = (e) => {
    const v = levelAt(e.clientX);
    if (v == null) return;
    hold(r, { vol: v });
    bridge.mixer.set(r.pid, v);
  };

  return (
    <div className="flex h-[30px] shrink-0 items-center gap-2.5 rounded-ctl bg-s1 px-2.5">
      <button
        type="button"
        aria-pressed={r.muted}
        aria-label={`${r.muted ? 'Unmute' : 'Mute'} ${r.name}`}
        onClick={() => { hold(r, { muted: !r.muted }); bridge.mixer.mute(r.pid, !r.muted); }}
        className={`grid h-5 w-5 shrink-0 place-items-center rounded-md transition-colors ${
          r.muted ? 'text-bad' : 'text-ink-3 hover:text-white'
        }`}
      >
        {r.muted ? <VolumeX size={14} strokeWidth={2} /> : <Volume2 size={14} strokeWidth={2} />}
      </button>

      <span dir="auto" title={r.name} className="w-[92px] shrink-0 truncate text-[11.5px] font-medium text-ink-2">
        {r.name}
      </span>

      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label={`${r.name} volume`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct(r.vol)}
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
        onPointerMove={(e) => dragging.current && move(e)}
        onPointerUp={(e) => { dragging.current = false; e.currentTarget.releasePointerCapture(e.pointerId); }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.1 : 0.02;
          // see Slider.jsx: Left and Right also turn the page unless this stops here
          const to = (v) => { e.preventDefault(); e.stopPropagation(); hold(r, { vol: v }); bridge.mixer.set(r.pid, v); };
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') to(Math.min(1, r.vol + step));
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') to(Math.max(0, r.vol - step));
        }}
        className={`relative h-1.5 min-w-0 flex-1 cursor-pointer touch-none rounded-full bg-s2 outline-none focus-visible:ring-2 focus-visible:ring-accent-ring ${
          r.muted ? 'opacity-40' : ''
        }`}
      >
        <i className="absolute inset-y-0 start-0 overflow-hidden rounded-full bg-white/30" style={{ width: `${pct(r.vol)}%` }}>
          {/* The peak rides inside the set level, not over the whole track: how loud it actually
              is right now can never exceed where the slider is, and drawing it as though it
              could would make a quiet app look like it was ignoring the mixer. */}
          <i
            className="absolute inset-0 origin-left bg-white transition-transform duration-100 ease-linear"
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, r.peak || 0))})` }}
          />
        </i>
      </div>

      <b className="w-[34px] shrink-0 text-end text-[11px] font-semibold tabular-nums text-ink-2">{pct(r.vol)}%</b>
    </div>
  );
}
