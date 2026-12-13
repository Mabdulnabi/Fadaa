import { useEffect, useState } from 'react';
import { Cpu, MemoryStick } from 'lucide-react';
import bridge from '../lib/nova';

/* How hard the machine is working, and what the weather is doing.
 *
 * The meters change colour at 70% and 90%. That is not decoration: a bar at 94% and a bar at
 * 40% are the same shape and nearly the same length at this size, and the whole point of a
 * glance-sized panel is that a glance is enough. */

const GB = (n) => (n / 2 ** 30).toFixed(1);

const WX = {
  0: ['Clear', '☀'], 1: ['Mainly clear', '🌤'], 2: ['Partly cloudy', '⛅'], 3: ['Overcast', '☁'],
  45: ['Fog', '🌫'], 48: ['Fog', '🌫'], 95: ['Thunderstorm', '⛈'], 96: ['Thunderstorm', '⛈'], 99: ['Thunderstorm', '⛈'],
};
/* The feed sends WMO codes. Only the ones above are named one by one; the ranges below cover
   the rest, because naming all ninety-nine would be ninety-nine chances to get one wrong for no
   gain at this size. */
const describe = (code) => {
  if (WX[code]) return WX[code];
  if (code >= 71 && code <= 77) return ['Snow', '🌨'];
  if (code === 85 || code === 86) return ['Snow', '🌨'];
  return ['Rain', '🌧'];
};

export default function System() {
  const [s, setS] = useState(null);
  const [w, setW] = useState(null);

  useEffect(() => {
    const offs = [bridge.onStats(setS), bridge.onWeather(setW)];
    bridge.system.snapshot().then((snap) => snap?.weather && setW(snap.weather));
    return () => offs.forEach((off) => off());
  }, []);

  return (
    <div className="grid h-full w-full grid-cols-[1fr_auto] gap-2">
      <div className="flex flex-col justify-center gap-2">
        <Meter icon={Cpu} name="Processor" v={s?.cpu} />
        <Meter
          icon={MemoryStick}
          name="Memory"
          v={s?.ram}
          note={s?.ramTotal ? `${GB(s.ramUsed)} / ${GB(s.ramTotal)} GB` : null}
        />
      </div>
      <Weather w={w} />
    </div>
  );
}

function Meter({ icon: Icon, name, v, note }) {
  const known = typeof v === 'number';
  const pct = known ? Math.round(v * 100) : 0;
  // 90 is "this is why your machine feels slow"; 70 is "it is working, but it is fine"
  const tone = !known ? 'bg-s2' : v >= 0.9 ? 'bg-bad' : v >= 0.7 ? 'bg-mic' : 'bg-accent';
  return (
    <div className="flex flex-col gap-1.5 rounded-card bg-s1 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <Icon size={14} strokeWidth={2} className="shrink-0 text-ink-3" />
        <span className="text-[12px] font-semibold text-ink-2">{name}</span>
        {note && <span className="truncate text-[10.5px] text-ink-3">{note}</span>}
        <b className="ms-auto text-[13px] font-semibold tabular-nums text-white">
          {known ? `${pct}%` : '—'}
        </b>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-s2">
        <i className={`block h-full rounded-full transition-[width,background-color] duration-300 ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Weather({ w }) {
  if (!w || w.temp == null) {
    return (
      <div className="grid w-[150px] place-items-center rounded-card bg-s1 text-[11px] text-ink-3">
        No weather
      </div>
    );
  }
  const [label, face] = describe(w.code);
  return (
    <div className="flex w-[150px] flex-col justify-center gap-0.5 rounded-card bg-s1 px-3.5 py-3">
      <span className="text-[26px] leading-none">{face}</span>
      <b className="text-[26px] font-semibold leading-tight text-white tabular-nums">{Math.round(w.temp)}°</b>
      <span className="truncate text-[12px] text-ink-2">{label}</span>
      {/* Two lines, not one. A city name and the day's range together overflow 150px and the
          range is what gets cut — which is the half that is actually about the weather. */}
      {w.city && <span className="truncate text-[10.5px] text-ink-3">{w.city}</span>}
      <span className="text-[10.5px] tabular-nums text-ink-3">
        H {Math.round(w.hi)}° L {Math.round(w.lo)}°
      </span>
    </div>
  );
}
