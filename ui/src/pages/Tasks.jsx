import { useEffect, useMemo, useState } from 'react';
import { Check, Clock, ExternalLink, ListTodo } from 'lucide-react';
import bridge from '../lib/nova';

/* What is on the list, and the two things worth doing to it from a notch.
 *
 * Ticking something off and pushing it back ten minutes are the whole of it. There is no way to
 * add a task here, and that is not an omission: the bridge offers list, done, snooze and open,
 * and a panel this size is a poor place to write a title, pick a date and set a reminder. The
 * button opens the real window for that, which is where those fields already live.
 *
 * Done tasks stay on screen rather than vanishing under the cursor. A row that disappears the
 * instant you tick it gives you nothing to undo and no way to see that you hit the right one;
 * it sinks to the bottom and greys out instead, and is gone by the next time you open this. */

const SNOOZE_MIN = 10;

function dueLabel(ms) {
  if (!ms) return null;
  const mins = Math.round((ms - Date.now()) / 60000);
  if (mins < -1440) return [`${Math.round(-mins / 1440)}d late`, 'bad'];
  if (mins < 0) return [`${-mins < 60 ? `${-mins}m` : `${Math.round(-mins / 60)}h`} late`, 'bad'];
  if (mins < 60) return [`in ${mins}m`, 'mic'];
  if (mins < 1440) return [`in ${Math.round(mins / 60)}h`, 'ink'];
  return [new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' }), 'ink'];
}

const TONE = { bad: 'text-bad', mic: 'text-mic', ink: 'text-ink-3' };

export default function Tasks() {
  const [list, setList] = useState([]);

  useEffect(() => {
    const off = bridge.onTasks((l) => setList(Array.isArray(l) ? l : []));
    bridge.tasks().then((l) => setList(Array.isArray(l) ? l : []));
    return off;
  }, []);

  /* Overdue first, then by when they are due, then everything undated — and the done ones at
     the bottom whatever their date. A list sorted purely by due date buries the thing that is
     already late under the things that are not. */
  const rows = useMemo(() => [...list].sort((a, b) => {
    if (!!a.done !== !!b.done) return a.done ? 1 : -1;
    if (!a.due !== !b.due) return a.due ? -1 : 1;
    return (a.due || 0) - (b.due || 0);
  }), [list]);

  const set = (id, change) => setList((l) => l.map((t) => (t.id === id ? { ...t, ...change } : t)));

  const toggle = (t) => {
    set(t.id, { done: !t.done });  // shown now; the feed confirms
    bridge.taskDone(t.id, !t.done);
  };

  const snooze = (t) => {
    set(t.id, { due: Date.now() + SNOOZE_MIN * 60000 });
    bridge.taskSnooze(t.id, SNOOZE_MIN);
  };

  if (!rows.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-ink-3">
        <ListTodo size={20} strokeWidth={1.8} />
        <p className="text-[11.5px]">Nothing on the list</p>
        <button
          type="button"
          onClick={() => bridge.tasksOpen()}
          className="mt-1 flex h-[26px] items-center gap-1.5 rounded-ctl bg-s1 px-3 text-[11.5px] font-semibold text-ink-2 transition-colors hover:bg-s1-hi hover:text-white"
        >
          <ExternalLink size={12} strokeWidth={2} />
          Open tasks
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col gap-1.5">
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {rows.map((t) => {
          const due = t.done ? null : dueLabel(t.due);
          return (
            <div
              key={t.id}
              className={`group flex h-[30px] shrink-0 items-center gap-2.5 rounded-ctl bg-s1 ps-2.5 pe-1 transition-colors hover:bg-s1-hi ${t.done ? 'opacity-45' : ''}`}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={!!t.done}
                aria-label={t.title}
                onClick={() => toggle(t)}
                className={[
                  // border-solid: style.css:45 (`button { border: 0 }`) kills the style, and
                  // Tailwind's `border` only sets the width — without it nothing draws
                  'grid h-[15px] w-[15px] shrink-0 place-items-center rounded-[5px] border-[1.5px] border-solid transition-colors',
                  t.done ? 'border-accent bg-accent text-black' : 'border-ink-3/60 text-transparent hover:border-white',
                ].join(' ')}
              >
                <Check size={10} strokeWidth={3.4} />
              </button>

              <span dir="auto" className={`min-w-0 flex-1 truncate text-[12px] text-ink-2 ${t.done ? 'line-through' : ''}`}>
                {t.title}
              </span>

              {t.tag && (
                <span className="shrink-0 rounded-full bg-s2 px-1.5 py-0.5 text-[9.5px] text-ink-3">{t.tag}</span>
              )}
              {due && <span className={`shrink-0 text-[10.5px] tabular-nums ${TONE[due[1]]}`}>{due[0]}</span>}

              {/* only on the ones it can do anything for, and only when you are over the row */}
              {!t.done && t.due ? (
                <button
                  type="button"
                  aria-label={`Push back ${SNOOZE_MIN} minutes`}
                  title={`Push back ${SNOOZE_MIN} minutes`}
                  onClick={() => snooze(t)}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-ink-3 opacity-0 transition-colors hover:text-white focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <Clock size={12} strokeWidth={2} />
                </button>
              ) : <span className="w-6 shrink-0" />}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => bridge.tasksOpen()}
        className="flex h-[26px] shrink-0 items-center justify-center gap-1.5 rounded-ctl bg-s1 text-[11.5px] font-semibold text-ink-3 transition-colors hover:bg-s1-hi hover:text-white"
      >
        <ExternalLink size={12} strokeWidth={2} />
        Open tasks
      </button>
    </div>
  );
}
