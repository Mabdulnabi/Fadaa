import { useEffect, useState } from 'react';
import { BellOff } from 'lucide-react';
import bridge from '../lib/nova';

/* What other apps said while فضاء was running.
 *
 * Nothing here is saved. The service that reads Windows' notification centre keeps nothing and
 * writes nothing, and this page does not change that: the list lives in memory for as long as
 * the app is open and goes when it closes. A page you can look at should not cost you a record
 * of your messages that you did not have before.
 *
 * Turning the feature off in Settings clears what is here too — a switch that leaves the old
 * ones on screen has not really been turned off. */

const MAX = 60;

function ago(ms) {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function Notifications() {
  const [items, setItems] = useState([]);
  const [, tick] = useState(0);

  useEffect(() => {
    const off = bridge.onAppNotify((n) => {
      if (!n || typeof n.id !== 'number') return;
      setItems((list) => [{ ...n, at: Date.now() }, ...list.filter((o) => o.id !== n.id)].slice(0, MAX));
    });
    const feats = (e) => {
      if (e.detail && e.detail.appNotify === false) setItems([]);
    };
    window.addEventListener('island:features', feats);
    // the ages are relative, so they go stale on their own without anything arriving
    const t = setInterval(() => tick((x) => x + 1), 30000);
    return () => { off(); window.removeEventListener('island:features', feats); clearInterval(t); };
  }, []);

  if (!items.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-10 text-center text-ink-3">
        <BellOff size={20} strokeWidth={1.8} />
        <p className="text-[11.5px] leading-relaxed">
          Notifications from other apps land here while فضاء is open. None are saved.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col gap-1 overflow-y-auto">
      {items.map((n) => (
        <button
          key={n.id}
          type="button"
          title={`Open ${n.app || ''}`}
          onClick={() => bridge.appNotifyOpen(n.id)}
          className="flex shrink-0 items-center gap-2.5 rounded-card bg-s1 px-2.5 py-2 text-start transition-colors hover:bg-s1-hi"
        >
          <Mark n={n} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-baseline gap-2">
              <b dir="auto" className="min-w-0 truncate text-[12px] font-semibold text-white">
                {n.title || n.app}
              </b>
              <i className="ms-auto shrink-0 not-italic text-[10px] text-ink-3">{ago(n.at)}</i>
            </span>
            <span dir="auto" className="truncate text-[11px] text-ink-3">{n.body}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/* The app's own colour when the service could read it, its initial on a flat tile when it could
   not. An icon slot left empty would make every row start at a different place. */
function Mark({ n }) {
  if (n.icon) return <img src={n.icon} alt="" className="h-7 w-7 shrink-0 rounded-[7px] object-contain" />;
  const rgb = Array.isArray(n.rgb) && n.rgb.length === 3 ? n.rgb.join(',') : null;
  return (
    <span
      className="grid h-7 w-7 shrink-0 place-items-center rounded-[7px] text-[12px] font-bold text-white"
      style={{ background: rgb ? `rgba(${rgb}, .9)` : 'var(--fd-s2, #23232A)' }}
    >
      {String(n.app || '?').trim()[0]?.toUpperCase() || '?'}
    </span>
  );
}
