import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { FADE } from './motion';

/* A menu that is allowed to leave its page.
 *
 * The page area is 164px with `overflow: hidden`, which is right: a page that spills past its
 * band would run under the pager. But a menu is not page content — it is a thing held above the
 * page for a moment — and a menu clipped to 164px shows two of its three options, which is worse
 * than no menu because the missing option is invisible rather than merely out of reach.
 *
 * So the menu renders into a layer that spans the whole island (`#fd-pop`, laid down by Shell)
 * and is positioned from its trigger's rectangle. That layer sits inside the island's own
 * rounded, clipping box, so a menu still cannot escape the island itself.
 *
 * It opens upward when there is room above and downward otherwise, rather than always upward:
 * the controls that use it sit in the bottom row today, but a menu that opens into the wall
 * because its trigger moved is the kind of thing nobody notices until a user does. */

export default function Popover({ anchor, align = 'start', width, children }) {
  const el = useRef(null);
  const [at, setAt] = useState(null);

  useLayoutEffect(() => {
    const layer = document.getElementById('fd-pop');
    const trigger = anchor.current;
    if (!layer || !trigger || !el.current) return;
    const place = () => {
      const l = layer.getBoundingClientRect();
      const t = trigger.getBoundingClientRect();
      const h = el.current.offsetHeight;
      const w = el.current.offsetWidth;
      const above = t.top - l.top - h - 6;
      const rtl = getComputedStyle(trigger).direction === 'rtl';
      // `start` and `end` mean the reading direction's start and end, so the menu lands on the
      // same side of its trigger in Arabic as in English.
      const left = (align === 'start') === !rtl ? t.left - l.left : t.right - l.right - w + l.width;
      setAt({
        top: above >= 0 ? above : t.bottom - l.top + 6,
        left: Math.max(4, Math.min(left, l.width - w - 4)),
      });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el.current);
    return () => ro.disconnect();
  }, [anchor, align]);

  const layer = typeof document !== 'undefined' ? document.getElementById('fd-pop') : null;
  if (!layer) return null;

  return createPortal(
    <motion.div
      ref={el}
      role="menu"
      initial={{ opacity: 0, y: 4, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 4, scale: 0.97 }}
      transition={FADE}
      style={{ width, ...(at ?? { top: 0, left: 0, visibility: 'hidden' }) }}
      className="pointer-events-auto absolute flex flex-col gap-1 rounded-card bg-[#141826] p-1.5 shadow-[0_14px_36px_rgba(0,0,0,.55)] ring-1 ring-inset ring-white/10"
    >
      {children}
    </motion.div>,
    layer,
  );
}
