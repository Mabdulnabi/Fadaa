import { motion } from 'framer-motion';
import { PRESS } from './motion';

/* One button shape for the whole header. It is a filled circle rather than a bare icon because
 * the panel sits over a starfield: a bare icon on a dark sky has no edge to aim at, and the
 * four header controls stop reading as one row. Disabled keeps the circle and drops the ink —
 * the row must not change width when a page has no neighbour on one side. */
export default function RoundButton({ icon: Icon, label, onClick, disabled, active, size = 16, className = '' }) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.9 }}
      transition={PRESS}
      onClick={(e) => { e.stopPropagation(); onClick?.(e); }}
      className={[
        'grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors',
        disabled
          ? 'cursor-default bg-chrome/50 text-white/25'
          : active
            ? 'cursor-pointer bg-accent text-white shadow-[0_0_12px_rgba(56,189,248,.5)]'
            : 'cursor-pointer bg-chrome text-ink-2 hover:bg-chrome-hi hover:text-white',
        className,
      ].join(' ')}
    >
      <Icon size={size} strokeWidth={2} />
    </motion.button>
  );
}
