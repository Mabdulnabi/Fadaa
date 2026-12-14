/* Quran Radio, on the island.
 *
 * The stream itself belongs to the island page -- one <audio>, started by the classic radio view,
 * so it keeps playing whatever layout is on screen and whatever tab is open. Two players on one
 * station would be two streams, and the one the stop button does not reach is the one that keeps
 * playing. So this page presses those same buttons through window.islandRadio and shows what it
 * reports back.
 *
 * The station on air gets the top of the page and the only warm colour, because while something
 * is playing that is the one thing the page is about. The rest is the list, grouped the way the
 * stations themselves are grouped, with the live one marked rather than restyled.
 */
import { useEffect, useMemo, useState } from 'react';
import { ListMusic, Pause, Play, Radio as RadioIcon, Search, Volume2 } from 'lucide-react';

import bridge from '../lib/nova';

const read = () => window.islandRadio?.get?.() || { on: false, live: false, station: null, stations: [], volume: 0.8, playing: '' };

export default function Radio() {
  const [s, setS] = useState(read);
  const [q, setQ] = useState('');

  useEffect(() => {
    const on = (e) => setS(e.detail || read());
    window.addEventListener('island:radio', on);
    // the view may have settled its stations before this page was ever opened
    setS(read());
    const t = setInterval(() => setS(read()), 3000);
    return () => { window.removeEventListener('island:radio', on); clearInterval(t); };
  }, []);

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = (s.stations || []).filter(
      (st) => !needle || `${st.name} ${st.group || ''}`.toLowerCase().includes(needle),
    );
    const out = [];
    for (const st of rows) {
      const label = st.group || 'راديو القرآن';
      if (out.at(-1)?.label !== label) out.push({ label, items: [] });
      out.at(-1).items.push(st);
    }
    return out;
  }, [s.stations, q]);

  const toggle = () => window.islandRadio?.toggle?.();
  const pick = (id) => window.islandRadio?.pick?.(id);

  return (
    <div className="flex h-full flex-col gap-2">
      {/* what is on air */}
      <div className="flex shrink-0 items-center gap-2.5 rounded-card bg-s1 p-2.5">
        <button
          type="button"
          onClick={toggle}
          disabled={!s.station}
          aria-label={s.on ? 'Stop' : 'Play'}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-ctl bg-gold/15 text-gold transition-colors hover:bg-gold/25 disabled:opacity-40"
        >
          {s.on ? <Pause size={16} strokeWidth={2.4} /> : <Play size={16} strokeWidth={2.4} />}
        </button>

        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[9.5px] uppercase tracking-[0.14em] text-ink-3">
            {s.on && s.live
              ? <><i className="h-1.5 w-1.5 rounded-full bg-gold" /> بث مباشر</>
              : (s.playing || s.station?.group || 'راديو القرآن')}
          </p>
          <p dir="auto" className="truncate text-[13px] font-semibold text-ink">
            {s.station?.name || 'لا توجد محطة'}
          </p>
        </div>

        <div className="flex w-[84px] shrink-0 items-center gap-1.5">
          <Volume2 size={13} strokeWidth={2.2} className="shrink-0 text-ink-3" />
          <input
            type="range" min="0" max="100"
            value={Math.round((s.volume ?? 0.8) * 100)}
            onChange={(e) => window.islandRadio?.setVolume?.(Number(e.target.value) / 100)}
            onKeyDown={(e) => e.stopPropagation()}
            aria-label="Volume"
            className="h-1 w-full appearance-none rounded-full bg-s2 accent-gold"
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="relative flex-1">
        <Search size={13} strokeWidth={2.2}
          className="pointer-events-none absolute inset-y-0 start-2.5 my-auto text-ink-3" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="ابحث عن محطة"
          className="h-[26px] w-full rounded-ctl bg-s1 ps-7 pe-2.5 text-[11.5px] text-ink placeholder:text-ink-3 focus:outline-none"
          />
        </div>
        {/* a reciter's surahs are chosen in the Radio window, not in a notch */}
        <button type="button" onClick={() => bridge.radioOpen()} aria-label="Open the Radio window"
          className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-ctl bg-s1 text-ink-3 transition-colors hover:bg-s1-hi hover:text-white">
          <ListMusic size={13} strokeWidth={2.2} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
        {(s.stations || []).length === 0 && (
          <div className="flex h-full items-center justify-center px-6 text-center">
            <p className="text-[11px] leading-relaxed text-ink-3">
              لسه مفيش محطات. الإضافة بتجيبها أول ما تشتغل.
            </p>
          </div>
        )}

        {groups.length === 0 && (s.stations || []).length > 0 && (
          <p className="px-0.5 pt-2 text-[11px] text-ink-3">مفيش محطة بالاسم ده.</p>
        )}

        {groups.map((g) => (
          <div key={g.label}>
            <p dir="auto" className="mb-0.5 ps-0.5 text-[9px] uppercase tracking-[0.14em] text-ink-3">{g.label}</p>
            <div className="flex flex-col gap-px border-s border-white/10 ps-2.5">
              {g.items.map((st) => {
                const now = st.id === s.station?.id;
                return (
                  <button key={st.id} type="button" onClick={() => pick(st.id)}
                    className="flex items-center gap-2 rounded-ctl px-2 py-1 text-start transition-colors hover:bg-s1">
                    {now && s.on
                      ? <RadioIcon size={12} strokeWidth={2.4} className="shrink-0 text-gold" />
                      : <i className="h-1.5 w-1.5 shrink-0 rounded-full bg-white/15" />}
                    <span dir="auto" className={`min-w-0 flex-1 truncate text-[12px] ${now ? 'text-ink' : 'text-ink-2'}`}>
                      {st.name}
                    </span>
                    {now && <span className="shrink-0 text-[9.5px] uppercase tracking-[0.12em] text-gold/80">الآن</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
