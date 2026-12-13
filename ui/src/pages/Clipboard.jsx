import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Pin, Search, Trash2 } from 'lucide-react';
import bridge from '../lib/nova';

/* Everything you copied lately.
 *
 * The history is not kept here. The app already watches the clipboard and holds the list, and
 * this page reads that one list and asks the app to copy an entry back. A second copy in the
 * page would be a second history that drifts, and a page that still remembers what the app was
 * told to forget — which, for a clipboard, is the one failure that actually matters. */

/* An entry is `{ text, chars, long, pinned }`, not a bare string. `chars` is the length of the
   whole thing and `text` may be a truncated copy of it, so the count comes from `chars` rather
   than from what is in hand — otherwise a long entry would report its own truncation. */
const flat = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

/* What kind of thing it is, so a link does not read as a paragraph. The label on the right is
   the thing you scan by when every row is grey text of about the same length. */
function kindOf(c) {
  const s = flat(c.text);
  if (/^https?:\/\/\S+$/i.test(s)) return ['link', 'Link'];
  if (/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(s)) return ['mail', 'Email'];
  if (/^[-+]?\d[\d\s,.]*$/.test(s) && s.length < 24) return ['num', 'Number'];
  return ['text', `${c.chars ?? s.length} chars`];
}

const TONE = {
  link: 'text-accent',
  mail: 'text-cam',
  num: 'text-mic',
  text: 'text-ink-3',
};

export default function ClipboardPage() {
  const [clips, setClips] = useState([]);
  const [q, setQ] = useState('');
  const [copied, setCopied] = useState(null);
  const timer = useRef(null);

  useEffect(() => {
    const off = bridge.onClipboard((list) => setClips(Array.isArray(list) ? list : []));
    bridge.system.snapshot().then((s) => setClips(s?.clips || []));
    return () => { off(); clearTimeout(timer.current); };
  }, []);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return clips
      .map((c, i) => [c, i])
      .filter(([c]) => !needle || String(c?.text ?? '').toLowerCase().includes(needle));
  }, [clips, q]);

  const pin = (i, on) => {
    bridge.system.pinClip(i, on);
    // shown at once; the clipboard feed sends the authoritative list a moment later
    setClips((list) => list.map((c, j) => (j === i ? { ...c, pinned: on } : c)));
  };

  const copy = (i) => {
    bridge.system.copyClip(i);
    setCopied(i);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 1200);
  };

  return (
    <div className="flex h-full w-full flex-col gap-2">
      <div className="flex items-center gap-2">
        <label className="flex h-[29px] min-w-0 flex-1 items-center gap-2 rounded-ctl bg-s1 px-3">
          <Search size={14} strokeWidth={2} className="shrink-0 text-ink-3" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search what you copied"
            dir="auto"
            /* The Shell turns the page on Left and Right. Inside a text field those keys move
               the caret and must not also leave the page the field is on. */
            onKeyDown={(e) => e.stopPropagation()}
            className="min-w-0 flex-1 bg-transparent text-[12px] text-white outline-none placeholder:text-ink-3"
          />
        </label>
        <button
          type="button"
          onClick={() => bridge.system.clearClips()}
          aria-label="Clear clipboard history"
          className="grid h-[29px] w-[29px] shrink-0 place-items-center rounded-ctl bg-s1 text-ink-3 transition-colors hover:bg-bad/20 hover:text-bad"
        >
          <Trash2 size={14} strokeWidth={2} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {!list.length ? (
          <p className="grid flex-1 place-items-center text-[11.5px] text-ink-3">
            {q ? 'Nothing matches' : 'Text you copy shows up here'}
          </p>
        ) : list.map(([c, i]) => {
          const [k, note] = kindOf(c);
          return (
            <div
              key={i}
              className="group flex h-[30px] shrink-0 items-center gap-1 rounded-ctl bg-s1 ps-3 pe-1 transition-colors hover:bg-s1-hi"
            >
              <button
                type="button"
                onClick={() => copy(i)}
                title="Click to copy"
                className="flex min-w-0 flex-1 items-center gap-2 text-start"
              >
                <span dir="auto" className="min-w-0 flex-1 truncate text-[12px] text-ink-2">
                  {flat(c.text).slice(0, 160)}
                </span>
                {copied === i ? (
                  <span className="flex shrink-0 items-center gap-1 text-[10.5px] font-semibold text-ok">
                    <Check size={12} strokeWidth={2.6} /> Copied
                  </span>
                ) : (
                  <span className={`shrink-0 text-[10.5px] ${TONE[k]}`}>{note}</span>
                )}
              </button>
              {/* Pinning is what keeps an entry when the rest scroll off, so it belongs next to
                  the entry and not behind a menu. It stays visible once set, and otherwise only
                  appears on hover, so a list of unpinned rows is not a column of grey pins. */}
              <button
                type="button"
                aria-pressed={!!c.pinned}
                aria-label={c.pinned ? 'Unpin' : 'Pin'}
                onClick={(e) => { e.stopPropagation(); pin(i, !c.pinned); }}
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-md transition-colors ${
                  c.pinned ? 'text-accent' : 'text-ink-3 opacity-0 hover:text-white focus-visible:opacity-100 group-hover:opacity-100'
                }`}
              >
                <Pin size={12} strokeWidth={2} fill={c.pinned ? 'currentColor' : 'none'} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
