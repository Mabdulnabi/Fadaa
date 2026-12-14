import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Header from './Header';
import Pager from './Pager';
import { FADE } from './motion';

/* header / page / pager, and nothing else.
 *
 * The page in the middle is the only part that scrolls or changes size; the two ends are
 * fixed. Every page therefore gets exactly the same room and can be written against one
 * number instead of guessing what the shell left it. */

export default function Shell({ tabs, status, children, onReadNotifs }) {
  const [index, setIndex] = useState(0);
  const [settings, setSettings] = useState(false);
  const [bell, setBell] = useState(false);

  const page = tabs[index];
  const go = useCallback((d) => setIndex((i) => Math.min(tabs.length - 1, Math.max(0, i + d))), [tabs.length]);

  // the arrows are also the keyboard, which is how this is reachable without a mouse at all
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'Escape') { setSettings(false); setBell(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  /* The wheel moves between tabs -- but only when there is nothing under the pointer that the
     wheel was meant for. A list that can still scroll keeps its own wheel, so turning it inside
     Mini Note or the Link grid scrolls that list and does not throw the person onto another tab;
     once the list is at its end, the next turn moves on. Sideways always moves between tabs,
     since no page scrolls that way. One tab per gesture: a free-spinning wheel sends a burst of
     events, and a burst should not cross six tabs. */
  const wheel = useRef(0);
  const onWheel = useCallback(
    (e) => {
      if (settings || bell) return;
      const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      const d = sideways ? e.deltaX : e.deltaY;
      if (!d) return;

      if (!sideways) {
        for (const el of e.nativeEvent.composedPath?.() || []) {
          if (!(el instanceof HTMLElement)) continue;
          const room = el.scrollHeight - el.clientHeight;
          if (room <= 1 || getComputedStyle(el).overflowY === 'visible') continue;
          const left = d > 0 ? room - el.scrollTop : el.scrollTop;
          if (left > 1) return; // that list still has somewhere to go
        }
      }

      const now = Date.now();
      if (now - wheel.current < 260) return;
      wheel.current = now;
      go(d > 0 ? 1 : -1);
    },
    [go, settings, bell],
  );

  const title = settings ? 'Settings' : bell ? 'Notifications' : page?.label;
  const body = useMemo(() => children?.({ page, settings, bell }), [children, page, settings, bell]);

  return (
    <div
      onWheel={onWheel}
      className="relative flex h-full w-full select-none flex-col justify-between overflow-hidden rounded-[inherit]"
    >
      {/* Where menus go. Inside the island's clipping box, so nothing escapes the island, but
          outside the 164px page band, so a three-item menu is not cut to two. Pointer events are
          off here and switched back on by each menu, or this layer would eat every click meant
          for the page underneath it. */}
      <div id="fd-pop" className="pointer-events-none absolute inset-0 z-30" />
      <Header
        title={title}
        {...status}
        hasPrev={index > 0 && !settings && !bell}
        hasNext={index < tabs.length - 1 && !settings && !bell}
        onPrev={() => go(-1)}
        onNext={() => go(1)}
        settingsOpen={settings}
        onSettings={() => { setSettings((s) => !s); setBell(false); }}
        bellOpen={bell}
        onBell={() => { setBell((b) => { if (!b) onReadNotifs?.(); return !b; }); setSettings(false); }}
        unread={status?.unread}
      />

      <div className="relative z-10 flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden px-6">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={title}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FADE}
            className="flex min-h-0 w-full flex-1 flex-col"
          >
            {body}
          </motion.div>
        </AnimatePresence>
      </div>

      <Pager tabs={tabs} index={index} onSelect={(i) => { setIndex(i); setSettings(false); setBell(false); }} speed={status?.speed} />
    </div>
  );
}
