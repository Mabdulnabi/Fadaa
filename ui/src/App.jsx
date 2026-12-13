import { useEffect, useState } from 'react';
import {
  Bell, Clipboard, Cpu, Droplets, FileStack, ListTodo, Moon, Music,
  NotebookPen, SlidersHorizontal, Timer, Sun, Cloud, CloudRain, CloudSnow, CloudFog, CloudLightning,
} from 'lucide-react';
import bridge from './lib/nova';
import Shell from './ui/Shell';
import ClipboardPage from './pages/Clipboard';
import Focus from './pages/Focus';
import ControlCenter from './pages/ControlCenter';
import Mixer from './pages/Mixer';
import Note from './pages/Note';
import Notifications from './pages/Notifications';
import Prayer from './pages/Prayer';
import NowPlaying from './pages/NowPlaying';
import Shelf from './pages/Shelf';
import System from './pages/System';
import Tasks from './pages/Tasks';
import Water from './pages/Water';

/* The page list, and the one subscription that feeds the header.
 *
 * Pages are added here as they are ported; anything not yet written falls through to a plain
 * note rather than an empty frame, so the pager always has the full set and the dots never
 * change count under the user's hand mid-port. */

const PAGES = [
  { key: 'media', label: 'Now Playing', icon: Music, page: NowPlaying },
  { key: 'control', label: 'Control Center', icon: SlidersHorizontal, page: ControlCenter },
  { key: 'tasks', label: 'Tasks', icon: ListTodo, page: Tasks },
  { key: 'note', label: 'Mini Note', icon: NotebookPen, page: Note },
  { key: 'shelf', label: 'File Shelf', icon: FileStack, page: Shelf },
  { key: 'timer', label: 'Focus', icon: Timer, page: Focus },
  { key: 'water', label: 'Water', icon: Droplets, page: Water },
  { key: 'prayer', label: 'Prayer', icon: Moon, page: Prayer },
  { key: 'system', label: 'System', icon: Cpu, page: System },
  { key: 'clip', label: 'Clipboard', icon: Clipboard, page: ClipboardPage },
  { key: 'notif', label: 'Notifications', icon: Bell, page: Notifications },
  { key: 'mixer', label: 'Volume Mixer', icon: SlidersHorizontal, page: Mixer },
];

/* The weather feed names a condition; these are the faces we give those names. Anything the
   feed sends that is not in here falls back to the sun rather than to nothing — an empty slot
   in a status line reads as a bug, and being wrong about the cloud cover does not. */
const WX = { clear: Sun, sunny: Sun, clouds: Cloud, cloudy: Cloud, overcast: Cloud, rain: CloudRain, drizzle: CloudRain, snow: CloudSnow, fog: CloudFog, mist: CloudFog, thunder: CloudLightning };

const when = (d = new Date()) => ({
  date: d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' }),
  time: d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
});

export default function App() {
  const [status, setStatus] = useState({ when: when() });
  const patch = (p) => setStatus((s) => ({ ...s, ...p }));

  useEffect(() => {
    /* The clock lands on the minute rather than the second, because nothing on this row shows
       seconds — and it re-aims after every tick, so it does not drift the way a fixed 60s
       interval does once the machine has been asleep. */
    let timer;
    const tick = () => {
      patch({ when: when() });
      timer = setTimeout(tick, 60000 - (Date.now() % 60000) + 50);
    };
    tick();

    const offs = [
      bridge.onBattery((battery) => patch({ battery })),
      // a lit lens or a live mic is the one thing on this row worth a colour
      bridge.onPrivacy((p) => patch({ camActive: !!p?.camera, micActive: !!p?.mic })),
      bridge.onWeather((w) => patch({ weather: weatherOf(w) })),
      bridge.onFeatures((f) => patch({ speed: f?.animSpeed })),
      bridge.onAppNotify(() => setStatus((s) => ({ ...s, unread: (s.unread || 0) + 1 }))),
    ];

    bridge.features().then((f) => patch({ speed: f?.animSpeed }));

    return () => { clearTimeout(timer); offs.forEach((off) => off()); };
  }, []);

  return (
    <Shell tabs={PAGES} status={status} onReadNotifs={() => patch({ unread: 0 })}>
      {({ page, settings, bell }) => {
        if (settings) return <Blank what="Settings" />;
        if (bell) return <Blank what="Notifications" />;
        const P = page?.page;
        return P ? <P /> : <Blank what={page?.label} />;
      }}
    </Shell>
  );
}

function weatherOf(w) {
  if (!w || w.temp == null) return null;
  const Icon = WX[String(w.kind || w.code || '').toLowerCase()] || Sun;
  return { temp: `${Math.round(w.temp)}\u00b0`, place: w.place || w.city, icon: <Icon size={13} strokeWidth={2} /> };
}

function Blank({ what }) {
  return (
    <div className="grid h-full place-items-center text-[12px] text-ink-3">
      {what} is not ported yet
    </div>
  );
}
