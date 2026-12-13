import { ChevronRight } from 'lucide-react';

/* A thing that is on or off, and says which.
 *
 * The state line is not decoration: a tile that only shows a name makes you click it to find
 * out what it is doing, which on a Wi-Fi tile means you have just turned off your network to
 * read its status. The chevron says this one opens rather than toggles. */

export default function Tile({ icon: Icon, name, state, on, onClick, opens }) {
  /* 44px exactly. The expanded page gets 164px to work in; two rows of tiles and two level
     rows have to live inside that with their gaps, and a tile left to size itself from its
     own two lines of text comes out at 51 and pushes the volume slider off the bottom. */
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick?.(e); }}
      className={[
        'group flex h-11 w-full items-center gap-2.5 rounded-card px-3 text-start transition-colors',
        on ? 'bg-accent/[0.18] text-white ring-1 ring-inset ring-accent/40' : 'bg-s1 text-ink-2 hover:bg-s1-hi',
      ].join(' ')}
    >
      <Icon size={16} strokeWidth={2} className={on ? 'shrink-0 text-accent' : 'shrink-0 text-ink-3'} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[13px] font-semibold leading-tight">{name}</span>
        <span className="truncate text-[11px] leading-tight text-ink-3">{state}</span>
      </span>
      {opens && <ChevronRight size={14} strokeWidth={2} className="ms-auto shrink-0 text-ink-3" />}
    </button>
  );
}
