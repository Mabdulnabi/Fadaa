import { useEffect, useState } from 'react';
import { FileStack, FolderOpen, Trash2, X, QrCode } from 'lucide-react';
import bridge from '../lib/nova';
import ReceiveFromPhone from '../ui/ReceiveFromPhone';

/* Files dropped on the island, waiting to be used somewhere else.
 *
 * Click opens, right-click shows it in its folder, drag takes it out. The drag is the point of
 * the shelf — it exists so a file can be carried from one window to another without a folder in
 * between — and it goes through the app rather than the page: a web drag can only offer the
 * page's own data, where the app can hand the real file to whatever you drop it on.
 *
 * A screenshot put here on its own leaves again by itself, and says how long it has. That
 * countdown is why they can be dropped here automatically without the shelf silently filling
 * up with every screenshot ever taken. */

const timeLeft = (until) => {
  const m = Math.max(1, Math.ceil((until - Date.now()) / 60000));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`;
};

/* ...and files that never were on this PC: a phone on the same Wi-Fi sends them straight onto
   the shelf, which is the shelf's own question asked of a device that will never run this app. */
function FromPhone({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-[24px] shrink-0 items-center gap-1.5 rounded-ctl bg-s1 px-2.5 text-[11px] font-semibold text-ink-3 transition-colors hover:bg-s1-hi hover:text-white"
    >
      <QrCode size={11} strokeWidth={2.2} />
      Receive from Phone
    </button>
  );
}

export default function Shelf() {
  const [items, setItems] = useState([]);
  const [receiving, setReceiving] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    const off = bridge.onShelf((l) => setItems(Array.isArray(l) ? l : []));
    bridge.shelf.list().then((l) => setItems(Array.isArray(l) ? l : []));
    // the countdowns go stale on their own, with nothing arriving to redraw them
    const t = setInterval(() => tick((x) => x + 1), 30000);
    return () => { off(); clearInterval(t); };
  }, []);

  if (receiving) return <ReceiveFromPhone into="shelf" onBack={() => setReceiving(false)} />;

  if (!items.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-10 text-center text-ink-3">
        <FileStack size={20} strokeWidth={1.8} />
        <p className="text-[11.5px] leading-relaxed">
          Drop files on the island to keep them here, then drag them out where you need them.
        </p>
        <FromPhone onClick={() => setReceiving(true)} />
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col gap-1.5">
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-[11px] text-ink-3">{items.length} {items.length === 1 ? 'file' : 'files'}</span>
        <div className="ms-auto"><FromPhone onClick={() => setReceiving(true)} /></div>
        <button
          type="button"
          onClick={() => bridge.shelf.clear()}
          className="flex h-[24px] items-center gap-1.5 rounded-ctl bg-s1 px-2.5 text-[11px] font-semibold text-ink-3 transition-colors hover:bg-bad/20 hover:text-bad"
        >
          <Trash2 size={11} strokeWidth={2} />
          Clear
        </button>
      </div>

      <div className="grid min-h-0 flex-1 auto-rows-[44px] grid-cols-3 gap-1.5 overflow-y-auto">
        {items.map((f) => (
          <div
            key={f.path}
            title={`${f.name}\nClick to open · Right-click to show in folder · Drag to use`}
            draggable
            onDragStart={(e) => {
              /* The app does the drag, not the page: preventDefault stops the browser starting
                 its own, which could only carry text. */
              e.preventDefault();
              bridge.shelf.startDrag(f.path);
            }}
            onClick={() => bridge.shelf.open(f.path)}
            onContextMenu={(e) => { e.preventDefault(); bridge.shelf.reveal(f.path); }}
            className="group relative flex cursor-pointer items-center gap-2 rounded-card bg-s1 ps-2.5 pe-1 transition-colors hover:bg-s1-hi"
          >
            {f.icon
              ? <img src={f.icon} alt="" className="h-6 w-6 shrink-0 object-contain" />
              : <FolderOpen size={16} strokeWidth={1.8} className="shrink-0 text-ink-3" />}

            <span className="flex min-w-0 flex-1 flex-col">
              <span dir="auto" className="truncate text-[11.5px] font-medium text-ink-2">{f.name}</span>
              {f.until && (
                <span className="text-[10px] text-ink-3" title="Leaves the shelf on its own">
                  {timeLeft(f.until)} left
                </span>
              )}
            </span>

            <button
              type="button"
              aria-label={`Remove ${f.name}`}
              onClick={(e) => { e.stopPropagation(); bridge.shelf.remove(f.path); }}
              className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-ink-3 opacity-0 transition-colors hover:text-bad focus-visible:opacity-100 group-hover:opacity-100"
            >
              <X size={13} strokeWidth={2.4} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
