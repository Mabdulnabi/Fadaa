import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Package, Power } from 'lucide-react';
import bridge from '../lib/nova';

/* What is installed, and the one thing worth doing to it from a notch: switching it off.
 *
 * Adding and removing a plugin happens in Settings, and that is not an omission. Installing
 * checks a signature, can fetch a file, and can fail in ways that need explaining; removing
 * throws away what the plugin was keeping. Neither belongs behind a single click in a strip
 * this size. Turning one off is reversible and immediate, so it lives here.
 */

export default function Plugins() {
  const [list, setList] = useState([]);

  const load = useCallback(() => {
    Promise.resolve(bridge.pluginsInstalled()).then((l) => setList(Array.isArray(l) ? l : []));
  }, []);

  useEffect(() => {
    load();
    /* The list changes from the Settings window, which is a different page in a different
     * process: there is nothing here to notice it, so it is re-read on the way back in. */
    const on = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [load]);

  const toggle = (p) => {
    const on = !(p.enabled !== false);
    setList((l) => l.map((x) => (x.id === p.id ? { ...x, enabled: on } : x)));
    bridge.pluginEnable?.(p.id, on);
  };

  return (
    <div className="flex h-full w-full flex-col gap-1.5">
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-1">
        {list.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 text-ink-3">
            <Package size={18} strokeWidth={1.6} />
            <p className="text-[11.5px]">No plugins installed</p>
          </div>
        ) : list.map((p) => {
          const on = p.enabled !== false;
          return (
            <div key={p.id} className="flex shrink-0 items-center gap-2.5 rounded-ctl bg-s1 px-2 py-1.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] text-white">{p.name || p.id}</p>
                <p className="truncate text-[10px] text-ink-3">{p.description || ''}</p>
              </div>
              <button
                type="button"
                onClick={() => toggle(p)}
                aria-label={on ? `Turn ${p.name || p.id} off` : `Turn ${p.name || p.id} on`}
                aria-pressed={on}
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-md transition-colors ${on ? 'text-mic hover:text-white' : 'text-ink-3 hover:text-white'}`}
              >
                <Power size={13} strokeWidth={2.2} />
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => bridge.openSettings?.()}
        className="flex h-[26px] shrink-0 items-center justify-center gap-1.5 rounded-ctl bg-s1 text-[11.5px] font-semibold text-ink-3 transition-colors hover:bg-s1-hi hover:text-white"
      >
        <ExternalLink size={13} strokeWidth={2.2} />
        Add or remove in Settings
      </button>
    </div>
  );
}
