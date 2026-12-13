import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { SPRING } from './motion';

/* Dots while you are reading the page, icons the moment you reach for them.
 *
 * At rest this is not a control at all — no background, no border, no shadow, just the dots.
 * That matters more than it sounds: the pager sits on top of the page, and a permanent bar
 * across the foot of a 164px-tall panel costs a row of content on every page to show you
 * something you already know. Reaching for it is what turns it into a control, and the band
 * it then draws is the only translucent surface in the whole shell. */

export default function Pager({ tabs, index, onSelect, speed = 'smooth' }) {
  const [hot, setHot] = useState(false);
  const spring = SPRING[speed] ?? SPRING.smooth;
  if (tabs.length <= 1) return null;

  return (
    <div className="pointer-events-none relative z-30 flex w-full shrink-0 select-none items-center justify-center pb-1 pt-0.5" style={{ minHeight: 28 }}>
      <motion.div
        layout
        initial={false}
        onMouseEnter={() => setHot(true)}
        onMouseLeave={() => setHot(false)}
        onClick={(e) => e.stopPropagation()}
        animate={{ height: hot ? 34 : 20, paddingLeft: hot ? 8 : 10, paddingRight: hot ? 8 : 10 }}
        transition={spring}
        className={[
          'pointer-events-auto relative flex max-w-[calc(100%-24px)] cursor-pointer select-none items-center justify-center overflow-x-auto rounded-full transition-[background-color,border-color,box-shadow] duration-200 ease-out',
          hot
            ? 'gap-1 border border-white/20 bg-white/[0.12] shadow-pager backdrop-blur-2xl'
            : 'gap-1.5 border border-transparent bg-transparent shadow-none backdrop-blur-none',
        ].join(' ')}
      >
        <AnimatePresence mode="wait" initial={false}>
          {hot ? (
            <motion.div
              key="icons"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.1, ease: 'easeOut' }}
              className="flex items-center gap-1"
            >
              {tabs.map((t, i) => {
                const on = i === index;
                const Icon = t.icon;
                return (
                  <button
                    key={t.key}
                    type="button"
                    title={t.label}
                    aria-label={t.label}
                    aria-current={on || undefined}
                    onClick={(e) => { e.stopPropagation(); onSelect?.(i); }}
                    className={[
                      'relative grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full transition-colors duration-150',
                      on ? 'bg-accent text-white shadow-[0_1px_3px_rgba(56,189,248,.4)]' : 'text-white/75 hover:bg-white/15 hover:text-white',
                    ].join(' ')}
                  >
                    <Icon size={15} strokeWidth={2.2} />
                  </button>
                );
              })}
            </motion.div>
          ) : (
            <motion.div
              key="dots"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ duration: 0.1, ease: 'easeOut' }}
              className="flex items-center gap-1.5"
            >
              {tabs.map((t, i) => (
                <button
                  key={t.key}
                  type="button"
                  aria-label={t.label}
                  onClick={(e) => { e.stopPropagation(); onSelect?.(i); }}
                  className={[
                    'h-[5px] cursor-pointer rounded-full transition-all duration-200',
                    i === index ? 'w-4 bg-accent shadow-dot' : 'w-[5px] bg-white/50 hover:bg-white/80',
                  ].join(' ')}
                />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
