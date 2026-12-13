import { useCallback, useEffect, useRef } from 'react';

/* A level, as one line: what it is, where it sits, what it reads.
 *
 * It is a div and not an <input type=range> because the native track cannot be given a fill
 * that stops at the thumb without a browser-specific pseudo-element per engine, and the thumb
 * itself is the thing we most want to leave out. Keyboard support is put back by hand below,
 * because dropping the native element is not a reason to drop the arrow keys. */

export default function Slider({ icon: Icon, value, onChange, onCommit, label, format = (v) => `${Math.round(v * 100)}%`, trailing, bare }) {
  const track = useRef(null);
  const dragging = useRef(false);
  const last = useRef(value);

  const levelAt = useCallback((clientX) => {
    const r = track.current?.getBoundingClientRect();
    if (!r?.width) return null;
    // honour the writing direction: in Arabic the full end of the track is on the left
    const rtl = getComputedStyle(track.current).direction === 'rtl';
    const t = (clientX - r.left) / r.width;
    return Math.max(0, Math.min(1, rtl ? 1 - t : t));
  }, []);

  const move = useCallback((e) => {
    const v = levelAt(e.clientX);
    if (v == null) return;
    last.current = v;
    onChange?.(v);
  }, [levelAt, onChange]);

  /* The island follows the cursor, and a captured pointer wanders off it constantly while a
   * level is being dragged. islandHold keeps it open until the thumb is up. */
  const down = (e) => {
    dragging.current = true;
    window.islandHold?.(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    move(e);
  };

  const up = () => {
    dragging.current = false;
    window.islandHold?.(false);
  };

  // the page can be left mid-drag (the pager answers the arrow keys): never leave it held
  useEffect(() => () => window.islandHold?.(false), []);

  return (
    <div className={bare ? 'flex items-center py-1.5' : 'flex h-[29px] items-center gap-2.5 rounded-ctl bg-s1 px-3'}>
      {Icon && <Icon size={16} strokeWidth={2} className="shrink-0 text-ink-3" />}
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        onPointerDown={down}
        onPointerMove={(e) => dragging.current && move(e)}
        onPointerUp={(e) => {
          up();
          e.currentTarget.releasePointerCapture(e.pointerId);
          onCommit?.(last.current);
        }}
        onPointerCancel={up}
        onLostPointerCapture={up}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.1 : 0.02;
          const to = (v) => { e.preventDefault(); e.stopPropagation(); last.current = v; onChange?.(v); onCommit?.(v); };
          /* stopPropagation matters as much as preventDefault here: the Shell turns the page
             on Left and Right, so without it a keyboard nudge of a level would also flip to
             the next page — and the slider you were adjusting would leave the screen. */
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') to(Math.min(1, value + step));
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') to(Math.max(0, value - step));
          else if (e.key === 'Home') to(0);
          else if (e.key === 'End') to(1);
        }}
        className="relative h-1.5 min-w-0 flex-1 cursor-pointer touch-none rounded-full bg-s2 outline-none focus-visible:ring-2 focus-visible:ring-accent-ring"
      >
        <i className="absolute inset-y-0 start-0 rounded-full bg-white" style={{ width: `${value * 100}%` }} />
      </div>
      {!bare && <b className="min-w-[38px] text-end text-[11.5px] font-semibold tabular-nums text-ink-2">{format(value)}</b>}
      {trailing}
    </div>
  );
}
