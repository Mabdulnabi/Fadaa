import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell, BellOff, Check, CloudSun, MapPin, Moon, Sun, Sunrise, Sunset, Volume2, VolumeX,
} from 'lucide-react';
import bridge from '../lib/nova';

/* A copy of the design, in gold instead of green.
 *
 * Two states. The board most of the time; from the call until ten minutes after it, the call
 * itself. Everything shown here arrives already worked out from `views/prayer.js`, which owns
 * the data, the time-zone arithmetic, the reminders, the adhan and the chime and keeps running
 * whichever panel is on screen. A second copy of that arithmetic here could disagree with the
 * one that decides when the adhan is called. */

const read = () => window.islandPrayer?.() ?? null;

const EN = { fajr: 'Fajr', sunrise: 'Sunrise', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha', imsak: 'Imsak' };
const ICON = { fajr: Sunrise, dhuhr: Sun, asr: CloudSun, maghrib: Sunset, isha: Moon, sunrise: Sunrise, imsak: Moon };
const TINT = { fajr: 'text-orange-300', dhuhr: 'text-amber-300', asr: 'text-yellow-300', maghrib: 'text-orange-400', isha: 'text-indigo-300', sunrise: 'text-amber-200' };

const R = 19;
const C = 2 * Math.PI * R;

function Ring({ frac, left }) {
  return (
    <span className="relative grid h-[46px] w-[46px] shrink-0 place-items-center">
      <svg viewBox="0 0 46 46" className="absolute inset-0 -rotate-90">
        <circle cx="23" cy="23" r={R} fill="none" stroke="currentColor" strokeWidth="3" className="text-white/10" />
        <circle
          cx="23" cy="23" r={R} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"
          className="text-gold" strokeDasharray={C} strokeDashoffset={C * (1 - frac)}
        />
      </svg>
      <span className="flex flex-col items-center leading-none">
        <b dir="ltr" className="text-[9.5px] font-bold tabular-nums text-white">{left}</b>
        <span className="mt-[1px] text-[7.5px] text-white/60">left</span>
      </span>
    </span>
  );
}

function Slot({ id, children }) {
  const [el, setEl] = useState(null);
  // the header renders before this page does, so the node is looked up after mount
  useEffect(() => setEl(document.getElementById(id)), [id]);
  return el ? createPortal(children, el) : null;
}

export default function Prayer() {
  const [p, setP] = useState(read);

  useEffect(() => {
    const sync = () => setP(read());
    for (const e of ['island:prayer', 'island:features', 'island:adhan']) window.addEventListener(e, sync);
    sync();
    // the countdown is why this page needs a clock of its own; the events mark real changes
    const t = setInterval(sync, 1000);
    return () => {
      for (const e of ['island:prayer', 'island:features', 'island:adhan']) window.removeEventListener(e, sync);
      clearInterval(t);
    };
  }, []);

  if (!p) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-ink-3">
        <Moon size={20} strokeWidth={1.8} />
        <p className="text-[11.5px]">Waiting for today's times</p>
      </div>
    );
  }

  const head = (
    <>
      <Slot id="fd-head-start">
        <span className="flex h-[24px] max-w-[146px] items-center gap-1 rounded-full bg-s1 ps-2 pe-1 text-[10.5px] text-white">
          <MapPin size={10.5} strokeWidth={2} className="shrink-0 text-gold" />
          <span className="truncate">{p.city || '—'}</span>
          <span className="shrink-0 rounded-full bg-white/10 px-1 py-px text-[7.5px] font-bold text-ink-3">GPS</span>
        </span>
      </Slot>
      <Slot id="fd-head-end">
        <button
          type="button"
          aria-pressed={p.alerts}
          onClick={() => bridge.setFeatures({ prayerAlerts: !p.alerts })}
          className={`flex h-[24px] items-center gap-1 rounded-full px-2.5 text-[11px] font-bold transition-colors ${
            p.alerts ? 'bg-gold text-black hover:bg-gold/85' : 'bg-s1 text-ink-3 hover:text-white'
          }`}
        >
          {p.alerts ? <Bell size={11} strokeWidth={2.4} /> : <BellOff size={11} strokeWidth={2.4} />}
          Reminders
        </button>
      </Slot>
    </>
  );

  const list = p.rows.filter((r) => !r.marker);

  // ---------------- the call, while it is happening ----------------
  if (p.adhan) {
    const Icon = ICON[p.adhan.key] || Moon;
    return (
      <div className="flex h-full w-full flex-col gap-1.5">
        {head}
        <div className="flex min-h-0 flex-1 items-center gap-3 overflow-hidden rounded-card bg-gradient-to-r from-gold/20 via-gold/10 to-transparent px-3.5 ring-1 ring-inset ring-gold/25">
          <span className="relative grid h-[68px] w-[68px] shrink-0 place-items-center">
            <i className="absolute inset-0 rounded-full ring-1 ring-gold/20" />
            <i className="absolute inset-[8px] rounded-full ring-1 ring-gold/35" />
            <Icon size={28} strokeWidth={1.5} className="text-gold" />
          </span>

          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-gold">
              <i className="h-1.5 w-1.5 rounded-full bg-gold shadow-[0_0_8px_rgba(229,169,60,.9)]" />
              Adzan now
            </span>
            <b className="truncate text-[26px] font-extrabold leading-none text-white">{EN[p.adhan.key]}</b>
            <span className="truncate text-[11px] text-ink-3">
              {p.adhan.t24}{p.city ? ` · ${p.city}` : ''}
            </span>
          </span>

          <span className="flex w-[168px] shrink-0 flex-col gap-1.5">
            <button
              type="button"
              onClick={() => window.islandPrayerDone?.(p.adhan.key, true)}
              className="flex h-[32px] items-center justify-center gap-1.5 rounded-full bg-gold text-[12.5px] font-bold text-black transition-colors hover:bg-gold/85"
            >
              <Check size={14} strokeWidth={3} />
              Mark as prayed
            </button>
            <span className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.islandPrayerSnooze?.(5)}
                className="h-[26px] flex-1 rounded-full bg-s1 text-[11px] font-semibold text-ink-2 transition-colors hover:bg-s1-hi hover:text-white"
              >
                Snooze 5m
              </button>
              <button
                type="button"
                aria-pressed={p.adhan.muted}
                aria-label={p.adhan.muted ? 'Unmute this prayer' : 'Mute this prayer'}
                onClick={() => window.islandPrayerMute?.(p.adhan.key, !p.adhan.muted)}
                className={`grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full bg-s1 transition-colors hover:bg-s1-hi ${
                  p.adhan.muted ? 'text-bad' : 'text-ink-2 hover:text-white'
                }`}
              >
                {p.adhan.muted ? <VolumeX size={13} strokeWidth={2} /> : <Volume2 size={13} strokeWidth={2} />}
              </button>
            </span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {list.map((r) => (
            <span
              key={r.key}
              className={`flex h-[24px] min-w-0 flex-1 items-center justify-center gap-1 rounded-full text-[10.5px] ${
                r.key === p.adhan.key ? 'bg-gold/20 font-bold text-gold ring-1 ring-inset ring-gold/35'
                  : 'bg-s1 text-ink-3'
              }`}
            >
              <span className="truncate">{EN[r.key]}</span>
              <bdi dir="ltr" className="shrink-0 tabular-nums">{r.t24}</bdi>
            </span>
          ))}
        </div>
      </div>
    );
  }

  // ---------------- the board ----------------
  /* Fajr sits at one end of the line and Isha at the other, as in the design — no padding,
     so the line is the span of the day's prayers rather than a slice of a longer rule. The
     track is inset by a node radius so the end discs are not cut in half. */
  const lo = Math.min(...list.map((r) => r.min));
  const hi = Math.max(...list.map((r) => r.min));
  const at = (m) => `${Math.min(100, Math.max(0, ((m - lo) / (hi - lo)) * 100))}%`;

  return (
    <div className="flex h-full w-full flex-col gap-1.5">
      {head}

      <div className="flex min-h-0 flex-1 gap-1.5">
        <div className="flex w-[202px] shrink-0 flex-col justify-between overflow-hidden rounded-card bg-gradient-to-br from-gold/20 via-gold/10 to-transparent px-3 py-2 ring-1 ring-inset ring-gold/20">
          <div className="flex items-start gap-2">
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-center gap-1 text-[8.5px] font-bold uppercase tracking-[0.08em] text-gold">
                <i className="h-1.5 w-1.5 rounded-full bg-gold" />
                {p.next && !p.next.today ? 'Tomorrow' : 'Next prayer'}
              </span>
              <b className="truncate text-[19px] font-extrabold leading-none text-white">
                {p.next ? EN[p.next.key] : '—'}
              </b>
              <span dir="ltr" className="text-[21px] font-extrabold leading-none tabular-nums text-white">
                {p.next?.t24 || ''}
              </span>
            </span>
            <Ring frac={p.next?.frac ?? 0} left={p.next?.left || ''} />
          </div>

          <div className="flex items-center gap-3 text-[9.5px] text-ink-3">
            {p.imsak && <span>Imsak <bdi dir="ltr" className="font-bold text-white">{p.imsak.t24}</bdi></span>}
            {p.sunrise && <span>Sunrise <bdi dir="ltr" className="font-bold text-white">{p.sunrise.t24}</bdi></span>}
          </div>

          <span className="flex items-center gap-1 text-[9px] text-ink-3">
            <Bell size={9} strokeWidth={2} />
            Notif at adzan
          </span>
        </div>

        {/* The design draws this panel light. It follows the theme instead: one white slab
            in a dark island is a hole in it, and it would not move with the surface modes. */}
        <div className="flex min-w-0 flex-1 flex-col gap-1 rounded-card bg-white/[0.04] p-1 ring-1 ring-inset ring-white/[0.07]">
          {list.map((r) => {
            const Icon = ICON[r.key] || Moon;
            return (
              <div
                key={r.key}
                className={[
                  'flex min-h-0 flex-1 items-center gap-1.5 rounded-[9px] ps-2 pe-1',
                  r.state === 'next' ? 'bg-gold/15 ring-1 ring-inset ring-gold/35' : 'bg-s1',
                ].join(' ')}
              >
                <Icon
                  size={13}
                  strokeWidth={1.9}
                  className={`shrink-0 ${r.state === 'next' ? 'text-gold' : TINT[r.key] || 'text-ink-3'} ${r.state === 'past' ? 'opacity-50' : ''}`}
                />
                <b className={`truncate text-[12px] font-semibold ${
                  r.state === 'next' ? 'text-gold' : r.state === 'past' ? 'text-ink-3' : 'text-ink-2'
                }`}>
                  {EN[r.key]}
                </b>
                {r.state === 'next' && (
                  <span className="shrink-0 rounded-[4px] bg-gold px-1 py-px text-[8px] font-extrabold uppercase tracking-wide text-black">
                    Next
                  </span>
                )}
                <bdi dir="ltr" className={`ms-auto shrink-0 text-[12px] font-bold tabular-nums ${
                  r.state === 'next' ? 'text-gold' : r.state === 'past' ? 'text-ink-3' : 'text-white'
                }`}>
                  {r.t24}
                </bdi>

                <button
                  type="button"
                  aria-pressed={!r.muted}
                  aria-label={`${r.muted ? 'Unmute' : 'Mute'} ${EN[r.key]}`}
                  onClick={() => window.islandPrayerMute?.(r.key, !r.muted)}
                  className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded transition-colors ${
                    r.muted ? 'text-ink-3/45 hover:text-white' : 'text-ink-3 hover:text-gold'
                  }`}
                >
                  {r.muted ? <BellOff size={11} strokeWidth={2} /> : <Bell size={11} strokeWidth={2} />}
                </button>

                {/* border-solid is not decoration: style.css:45 is `button { border: 0 }`, a type
                    selector, and Tailwind's `border` sets only the width — without it the style
                    stays `none` and the ring never draws. */}
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={!!r.done}
                  aria-label={`Mark ${EN[r.key]} as prayed`}
                  onClick={() => window.islandPrayerDone?.(r.key, !r.done)}
                  className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-[1.5px] border-solid transition-colors ${
                    r.done ? 'border-gold bg-gold text-black' : 'border-ink-3/70 text-transparent hover:border-white hover:bg-white/10'
                  }`}
                >
                  <Check size={11} strokeWidth={3} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* The day as one line: the five prayers only, as in the design — sunrise is not one of
          them and is already named on the card. A disc is filled once you have marked that
          prayer and hollow until then, so the line reads as the day's progress rather than the
          clock's; the next one is the sun, which is what you are looking for. */}
      <div className="relative mx-[9px] h-[29px] shrink-0">
        {/* bg-s1 was invisible here: it is a surface colour meant to sit against the page, not
            a line meant to be seen on it. */}
        <div className="absolute inset-x-0 top-[6px] h-[3px] rounded-full bg-white/15" />
        {/* No `nowOn` guard. After Isha the clock is past the end of the line, which is exactly
            when the line should read as full — guarding on it made the whole bar vanish for the
            rest of the night. at() already clamps to the ends. */}
        <div className="absolute top-[6px] h-[3px] rounded-full bg-gold" style={{ left: 0, width: at(p.nowMin) }} />
        {list.map((r) => (
          <div
            key={r.key}
            title={`${EN[r.key]} ${r.t24}`}
            className="absolute top-0 flex -translate-x-1/2 flex-col items-center gap-[3px]"
            style={{ left: at(r.min) }}
          >
            {r.state === 'next' ? (
              <Sun size={15} strokeWidth={2.4} className="-mt-[1px] text-gold" fill="currentColor" />
            ) : (
              <i className={`mt-[1px] block h-[13px] w-[13px] rounded-full border-[2.5px] border-solid ${
                r.done ? 'border-white bg-gold' : 'border-white bg-s1'
              }`} />
            )}
            <span className={`truncate text-[8.5px] ${r.state === 'next' ? 'font-bold text-gold' : 'text-ink-3'}`}>
              {EN[r.key]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
