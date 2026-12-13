import { AnimatePresence, motion } from 'framer-motion';
import { Bell, ChevronLeft, ChevronRight, Home, Settings } from 'lucide-react';
import RoundButton from './RoundButton';
import { FADE } from './motion';

/* Two rows: what the machine is doing, then where you are.
 *
 * The title is taken out of the flow and centred absolutely between the two button groups.
 * That is the whole reason this header works where the old one didn't: left to sit in the
 * row, a long page name pushes against the buttons, and beside a long track name the two
 * overlap outright. Pinned to the middle it is never pushed and never pushes. */

function Battery({ percent, charging }) {
  if (percent == null || percent > 100) return null;
  const good = charging || percent >= 80;
  const low = percent <= 20;
  const edge = good ? 'border-ok' : low ? 'border-bad' : 'border-white/70';
  const fill = good ? 'bg-ok' : low ? 'bg-bad' : 'bg-white';
  const text = good ? 'text-ok' : low ? 'text-bad' : 'text-white/85';
  return (
    <>
      <span className={`relative flex h-[9.5px] w-[18px] items-center rounded-[2.5px] border p-[1.5px] ${edge}`}>
        <i className={`h-full rounded-[1px] transition-all duration-300 ${fill}`} style={{ width: `${Math.max(10, Math.min(100, percent))}%` }} />
        <i className={`absolute -right-[2.5px] bottom-[2px] top-[2px] w-[1.5px] rounded-r-[1px] ${edge.replace('border', 'bg')}`} />
      </span>
      <span className={`text-status font-medium tabular-nums ${text}`}>{percent}%</span>
    </>
  );
}

export default function Header({
  title, battery, when, weather, camActive, micActive,
  hasPrev, hasNext, onPrev, onNext,
  onSettings, settingsOpen, onBell, bellOpen, unread = 0,
}) {
  const gear = (
    <div className="relative">
      <RoundButton
        icon={settingsOpen ? Home : Settings}
        size={15}
        label={settingsOpen ? 'Back' : 'Settings'}
        onClick={onSettings}
      />
    </div>
  );

  return (
    <header className="w-full shrink-0 select-none px-6 pb-1 pt-2.5" onClick={(e) => e.stopPropagation()}>
      {/* the state of the machine, in a line that reads as a footnote */}
      <div className="flex h-[22px] w-full items-center justify-between text-status tabular-nums text-ink-3">
        <div className="flex min-w-[64px] shrink-0 items-center gap-1.5">
          <Battery percent={battery?.percent} charging={battery?.charging} />
        </div>
        <div className="flex items-center gap-2">
          <span>{when?.date}</span>
          <span>{when?.time}</span>
        </div>
        <div className="flex min-w-[64px] shrink-0 items-center justify-end gap-1.5">
          {weather && (
            <span className="flex items-center gap-1" title={weather.place || undefined}>
              {weather.icon}
              <span>{weather.temp}</span>
            </span>
          )}
          {/* a lit lens or a live mic is the one thing here worth a colour */}
          {camActive && <i className="h-1.5 w-1.5 rounded-full bg-cam shadow-[0_0_6px_#34C759]" title="Camera in use" />}
          {micActive && <i className="h-1.5 w-1.5 rounded-full bg-mic shadow-[0_0_6px_#FF9F0A]" title="Microphone in use" />}
        </div>
      </div>

      {/* where you are */}
      <div className="relative mt-2 flex w-full items-center justify-between gap-3">
        <div className="z-10 flex shrink-0 items-center gap-2">
          <RoundButton icon={ChevronLeft} label="Previous page" onClick={onPrev} disabled={!hasPrev} />
          <div className="relative">
            <RoundButton icon={Bell} size={15} label="Notifications" onClick={onBell} active={bellOpen} />
            {unread > 0 && !bellOpen && (
              <i className="pointer-events-none absolute right-1 top-1 h-2 w-2 rounded-full bg-accent shadow-[0_0_6px_rgba(56,189,248,.9)]" />
            )}
          </div>
          {/* Slots a page can portal its own controls into, the way #fd-pop takes menus. A
              prop threaded from a page up through Shell would touch all twelve for one page.
              It belongs INSIDE this group: as a direct child of the justify-between row it was
              spread to the middle, right on top of the absolutely-centred title. */}
          <div id="fd-head-start" className="flex shrink-0 items-center gap-2 empty:hidden" />
        </div>

        <div className="absolute inset-x-20 flex min-w-0 items-center justify-center overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={title}
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={FADE}
              title={title}
              className="block truncate text-center text-title text-white"
            >
              {title}
            </motion.span>
          </AnimatePresence>
        </div>

        <div className="z-10 flex shrink-0 items-center gap-2">
          <div id="fd-head-end" className="flex items-center gap-2 empty:hidden" />
          {gear}
          <RoundButton icon={ChevronRight} label="Next page" onClick={onNext} disabled={!hasNext} />
        </div>
      </div>
    </header>
  );
}
