import { useEffect, useState } from 'react';
import { Bell, BellOff, Moon } from 'lucide-react';
import bridge from '../lib/nova';

/* Today's times, and how long until the next one.
 *
 * This page shows and does nothing else. `views/prayer.js` owns the data, the time-zone
 * arithmetic, the reminders, the adhan, the chime and the ten-minutes-before toast, and it
 * keeps running whichever panel is on screen. Repeating any of that here would call the adhan
 * twice; repeating only the arithmetic would be worse in a quieter way — a page showing one
 * time while the call comes at another is the single worst thing this app could get wrong.
 *
 * So everything below arrives already formatted from `islandPrayer()`, in the location's own
 * time, the way a mosque timetable is written rather than the way the PC's clock is set.
 *
 * The one control is the bell, and it only flips the shared `prayerAlerts` switch — the same
 * one the classic tab and the Settings window use. */

const read = () => window.islandPrayer?.() ?? null;

export default function Prayer() {
  const [p, setP] = useState(read);

  useEffect(() => {
    const sync = () => setP(read());
    window.addEventListener('island:prayer', sync);
    window.addEventListener('island:features', sync);
    sync();
    // the countdown is the reason for a clock of our own; the event only marks real changes
    const t = setInterval(sync, 1000);
    return () => {
      window.removeEventListener('island:prayer', sync);
      window.removeEventListener('island:features', sync);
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

  return (
    <div className="flex h-full w-full gap-2.5" dir="rtl">
      {/* The next prayer, as the one thing you came to find out. It gets the gold, the size,
          and the whole left column, because the list behind it answers a question nobody opened
          a notch to ask. */}
      <div className="relative flex w-[188px] shrink-0 flex-col justify-center gap-0.5 overflow-hidden rounded-card bg-gold/10 px-4 ring-1 ring-inset ring-gold/25">
        <span className="text-[11px] text-gold/80">
          {p.next ? (p.next.today ? 'الصلاة القادمة' : 'صلاة الغد') : 'الصلاة القادمة'}
        </span>
        <b className="font-quran text-[26px] font-normal leading-tight text-white">{p.next?.name || '—'}</b>
        <span dir="ltr" className="text-start text-[12.5px] tabular-nums text-ink-2">{p.next?.time || ''}</span>
        {/* "16:34" on its own, directly under "6:19 PM", reads as a clock time — and a wrong
            one. The word is what tells you it is a countdown; the format alone cannot, because
            under an hour it is m:ss and over one it is h:mm:ss. */}
        <span className="flex items-baseline gap-1.5">
          <b dir="ltr" className="text-[19px] font-semibold tabular-nums text-gold">{p.next?.left || ''}</b>
          <span className="text-[11px] text-gold/70">متبقٍ</span>
        </span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex shrink-0 items-center gap-2">
          <span className="min-w-0 shrink truncate text-[10.5px] text-ink-3">
            {[p.city, p.hijri].filter(Boolean).join(' · ')}
          </span>
          <button
            type="button"
            aria-pressed={p.alerts}
            aria-label={p.alerts ? 'إيقاف تنبيه الأذان' : 'تشغيل تنبيه الأذان'}
            title={p.alerts ? 'التنبيه مفعّل' : 'التنبيه متوقّف'}
            onClick={() => bridge.setFeatures({ prayerAlerts: !p.alerts })}
            className={`grid h-[22px] w-[22px] shrink-0 place-items-center rounded-md transition-colors ${
              p.alerts ? 'text-gold' : 'text-ink-3 hover:text-white'
            }`}
          >
            {p.alerts ? <Bell size={13} strokeWidth={2} /> : <BellOff size={13} strokeWidth={2} />}
          </button>
        </div>

        {/* Two columns of three. Six rows stacked would need 24px each to fit the band, which is
            too tight to read Arabic at a glance — and glancing is the whole use of this page. */}
        <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-3 gap-x-2 gap-y-1">
          {p.rows.map((r) => (
            <div
              key={r.key}
              className={[
                'flex items-center gap-2 rounded-ctl px-2.5',
                r.state === 'next' ? 'bg-gold/15 ring-1 ring-inset ring-gold/30'
                  : r.state === 'past' ? 'bg-s1/60 opacity-45' : 'bg-s1',
              ].join(' ')}
            >
              <b className={[
                'truncate font-quran text-[15px] font-normal',
                r.state === 'next' ? 'text-gold' : r.marker ? 'text-ink-3' : 'text-ink-2',
              ].join(' ')}>
                {r.name}
              </b>
              <span dir="ltr" className="ms-auto shrink-0 text-[11.5px] tabular-nums text-ink-3">{r.time}</span>
            </div>
          ))}
        </div>

        {p.ramadan && (
          <p className="shrink-0 truncate text-[10.5px] text-gold/85">
            رمضان كريم · {p.ramadan.name} <bdi dir="ltr">{p.ramadan.time}</bdi> · بعد{' '}
            <bdi dir="ltr">{p.ramadan.left}</bdi>
          </p>
        )}
      </div>
    </div>
  );
}
