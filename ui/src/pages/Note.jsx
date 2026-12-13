import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pin, Plus, Search, Trash2 } from 'lucide-react';
import bridge from '../lib/nova';

/* Somewhere to put a thought without opening anything.
 *
 * A note is whatever you typed — nothing is formatted and nothing is parsed. Notes live in the
 * app's own store under the "notes" namespace, which is the same place the classic tab keeps
 * them and the same shape, so the two see one set of notes:
 *
 *   { v: 1, items: [{ id, text, pin, at }] }   // pinned first, then newest
 *
 * Saving is on a short debounce rather than on blur, because the island can close the moment
 * the cursor leaves it. A note you typed and lost is worse than one extra write — and for the
 * same reason the panel writes immediately when the island closes, without waiting out the
 * debounce it is in the middle of. */

const NS = 'notes';
const KEY = 'mini';
const MAX_TEXT = 8000;   // past this is almost certainly a paste gone wrong
const MAX_NOTES = 200;
const SAVE_MS = 450;

const now = () => Date.now();
const titleOf = (t) => (t || '').trim().split('\n', 1)[0].slice(0, 60) || 'Untitled';
const bodyOf = (t) => (t || '').trim().split('\n').slice(1).join(' ').slice(0, 90);
const order = (list) => [...list].sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || b.at - a.at);

function when(ms) {
  const d = new Date(ms);
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 864e5);
  if (days === 0) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

const fresh = (text = '') => ({
  id: `n${now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  text, pin: false, at: now(),
});

export default function Note() {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(null);
  const [q, setQ] = useState('');
  const loaded = useRef(false);
  const timer = useRef(null);
  const live = useRef([]);      // what to write when the island closes, without waiting
  live.current = items;

  const write = useCallback((list, keep) => {
    bridge.store.set(NS, KEY, {
      v: 1,
      items: order(list).filter((n) => n.text.trim() || n.id === keep).slice(0, MAX_NOTES),
    });
  }, []);

  const save = useCallback((list, keep) => {
    if (!loaded.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => write(list, keep), SAVE_MS);
  }, [write]);

  useEffect(() => {
    let alive = true;
    bridge.store.get(NS, KEY).then((raw) => {
      if (!alive) return;
      const list = (Array.isArray(raw?.items) ? raw.items : [])
        .filter((n) => n && typeof n.id === 'string' && typeof n.text === 'string')
        .slice(0, MAX_NOTES)
        .map((n) => ({ id: n.id, text: n.text.slice(0, MAX_TEXT), pin: !!n.pin, at: Number(n.at) || now() }));
      const seeded = list.length ? list : [fresh()];
      loaded.current = true;
      setItems(seeded);
      setOpen(order(seeded)[0].id);
    });

    // the island can close mid-word; write what is there before it does
    const closing = (e) => {
      if (e.detail?.mode === 'expanded' || !loaded.current) return;
      clearTimeout(timer.current);
      write(live.current, null);
    };
    window.addEventListener('island:mode', closing);
    return () => {
      alive = false;
      window.removeEventListener('island:mode', closing);
      clearTimeout(timer.current);
      if (loaded.current) write(live.current, null);
    };
  }, [write]);

  const current = items.find((n) => n.id === open) || null;
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return order(items).filter((n) => !needle || n.text.toLowerCase().includes(needle));
  }, [items, q]);

  const edit = (text) => {
    const next = items.map((n) => (n.id === open ? { ...n, text: text.slice(0, MAX_TEXT), at: now() } : n));
    setItems(next);
    save(next, open);
  };

  const add = () => {
    // a blank note already open is the new note; a second would leave the first behind
    if (current && !current.text.trim()) return;
    const n = fresh();
    setItems((l) => [n, ...l]);
    setOpen(n.id);
  };

  const patch = (change) => {
    const next = items.map((n) => (n.id === open ? { ...n, ...change } : n));
    setItems(next);
    save(next, open);
  };

  const remove = () => {
    const rest = items.filter((n) => n.id !== open);
    const next = rest.length ? rest : [fresh()];
    setItems(next);
    setOpen(order(next)[0].id);
    save(next, null);
  };

  return (
    <div className="flex h-full w-full gap-2">
      <div className="flex w-[168px] shrink-0 flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <label className="flex h-[27px] min-w-0 flex-1 items-center gap-1.5 rounded-ctl bg-s1 px-2.5">
            <Search size={13} strokeWidth={2} className="shrink-0 text-ink-3" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search"
              dir="auto"
              onKeyDown={(e) => e.stopPropagation()}
              className="min-w-0 flex-1 bg-transparent text-[11.5px] text-white outline-none placeholder:text-ink-3"
            />
          </label>
          <button
            type="button"
            aria-label="New note"
            onClick={add}
            className="grid h-[27px] w-[27px] shrink-0 place-items-center rounded-ctl bg-s1 text-ink-3 transition-colors hover:bg-s1-hi hover:text-white"
          >
            <Plus size={14} strokeWidth={2.4} />
          </button>
        </div>

        <div role="listbox" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          {!list.length ? (
            <p className="grid flex-1 place-items-center text-[11px] text-ink-3">
              {q ? 'Nothing matches' : 'No notes yet'}
            </p>
          ) : list.map((n) => (
            <button
              key={n.id}
              type="button"
              role="option"
              aria-selected={n.id === open}
              onClick={() => setOpen(n.id)}
              className={[
                'flex shrink-0 flex-col gap-0.5 rounded-ctl px-2.5 py-1.5 text-start transition-colors',
                n.id === open ? 'bg-accent/15 ring-1 ring-inset ring-accent/35' : 'bg-s1 hover:bg-s1-hi',
              ].join(' ')}
            >
              <span dir="auto" className="flex items-center gap-1 truncate text-[11.5px] font-semibold text-white">
                {n.pin && <Pin size={9} strokeWidth={2.4} fill="currentColor" className="shrink-0 text-accent" />}
                <span className="truncate">{titleOf(n.text)}</span>
              </span>
              <span dir="auto" className="truncate text-[10.5px] text-ink-3">{bodyOf(n.text) || 'Empty'}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <textarea
          value={current?.text ?? ''}
          onChange={(e) => edit(e.target.value)}
          placeholder="Write something"
          dir="auto"
          spellCheck={false}
          /* Left and Right turn the page; inside the editor they move the caret and nothing else */
          onKeyDown={(e) => e.stopPropagation()}
          className="min-h-0 flex-1 resize-none rounded-card bg-s1 px-3 py-2.5 text-[12.5px] leading-relaxed text-white outline-none placeholder:text-ink-3 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/40"
        />
        <div className="flex h-[22px] shrink-0 items-center gap-1.5">
          <span className="text-[10.5px] text-ink-3">{current ? when(current.at) : ''}</span>
          <button
            type="button"
            aria-pressed={!!current?.pin}
            aria-label={current?.pin ? 'Unpin' : 'Pin'}
            onClick={() => patch({ pin: !current?.pin })}
            className={`ms-auto grid h-[22px] w-[22px] place-items-center rounded-md transition-colors ${
              current?.pin ? 'text-accent' : 'text-ink-3 hover:text-white'
            }`}
          >
            <Pin size={12} strokeWidth={2} fill={current?.pin ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            aria-label="Delete note"
            onClick={remove}
            className="grid h-[22px] w-[22px] place-items-center rounded-md text-ink-3 transition-colors hover:text-bad"
          >
            <Trash2 size={12} strokeWidth={2} />
          </button>
        </div>
      </div>
    </div>
  );
}
