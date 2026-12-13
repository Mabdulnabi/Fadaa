import { motion } from 'framer-motion';
import { PRESS } from './motion';

/* The small utilities — the things you reach for and are done with. They are square and
 * unlabelled because there are eight of them and a label each would cost the row its width;
 * the title is what names them, and the icon set is doing the work. */
export default function SquareButton({ icon: Icon, label, onClick, danger }) {
  return (
    <motion.button
      type="button"
      title={label}
      aria-label={label}
      whileTap={{ scale: 0.9 }}
      transition={PRESS}
      onClick={(e) => { e.stopPropagation(); onClick?.(e); }}
      className={[
        'grid h-11 w-10 place-items-center rounded-ctl transition-colors',
        danger ? 'bg-bad/15 text-bad hover:bg-bad/25' : 'bg-s1 text-ink-2 hover:bg-s1-hi hover:text-white',
      ].join(' ')}
    >
      <Icon size={16} strokeWidth={2} />
    </motion.button>
  );
}
