// Prayer tab: today's times, next prayer with a live countdown, Hijri date, and reminders
// (10 minutes before and at the time). Also feeds the idle pill and the vertical pill.
(() => {
  const ORDER = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const NAMES = { imsak: 'الإمساك', fajr: 'الفجر', sunrise: 'الشروق', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
  const PRAYERS = ORDER.filter((k) => k !== 'sunrise');
  const isRamadan = (d) => d?.today?.hijriMonth === 9;
  const SOON_MIN = 10;

  const view = $('#v-prayer');
  const listEl = $('#pr-list');
  const bell = $('#pr-alerts');

  let data = null;
  const fired = new Set(); // reminders already shown this run

  // the bell and the Settings window share one switch (prayerAlerts)
  let alertsOn = true;

  /* Per-prayer state, kept in the generic store rather than in features.rs: `prayerAlerts` is
     one boolean and these are six, and neither of them is a setting the Settings window shows.
     `muted` is which prayers give no reminder; `done` is which ones you have marked as prayed.
     Both are read once at startup and written on change. */
  let muted = new Set();
  let done = { date: '', keys: new Set() };
  /* How long after the call the island keeps saying "now". Ten minutes is the same window the
     reminder already uses, so the card and the toast agree about what "now" means. */
  const ADHAN_MIN = 10;
  let snoozeUntil = 0;
  const saveMuted = () => bridge.store?.set?.('prayer', 'muted', [...muted]);
  const saveDone = () => bridge.store?.set?.('prayer', 'done', { date: done.date, keys: [...done.keys] });
  Promise.resolve(bridge.store?.get?.('prayer', 'muted')).then((v) => {
    if (Array.isArray(v)) { muted = new Set(v); emitPrayer(); }
  }).catch(() => {});
  Promise.resolve(bridge.store?.get?.('prayer', 'done')).then((v) => {
    // a tick mark is about today; yesterday's is not worth keeping
    if (v && Array.isArray(v.keys)) { done = { date: v.date || '', keys: new Set(v.keys) }; emitPrayer(); }
  }).catch(() => {});

  const showBell = () => bell.classList.toggle('on', alertsOn);
  showBell();
  window.addEventListener('island:features', (e) => {
    alertsOn = e.detail.prayerAlerts !== false;
    showBell();
  });
  bell.addEventListener('click', () => {
    alertsOn = !alertsOn;
    showBell();
    bridge.setFeatures({ prayerAlerts: alertsOn });
    if (window.islandPrayer) emitPrayer();
  });

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // "HH:MM" on `date` in the location's time zone -> the real moment (the PC may be elsewhere)
  let zone = '';
  function at(date, hhmm) {
    const [y, mo, d] = date.split('-').map(Number);
    const [h, mi] = hhmm.split(':').map(Number);
    const guess = Date.UTC(y, mo - 1, d, h, mi);
    if (!zone) return new Date(y, mo - 1, d, h, mi);
    try {
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
      }).formatToParts(new Date(guess)).map((x) => [x.type, Number(x.value)]));
      const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
      return new Date(guess - (shown - guess));
    } catch {
      return new Date(y, mo - 1, d, h, mi);
    }
  }
  // shown in the location's own time, like a mosque timetable
  const clock = (d) => {
    try {
      return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', ...(zone ? { timeZone: zone } : {}) });
    } catch {
      return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
  };
  /* 24-hour, for the panel. "5:09" with the AM/PM dropped to save room is genuinely ambiguous
     — Maghrib at 4:56 and Fajr at 5:09 read the same — and the panel has no space for the
     suffix. The classic tab keeps the 12-hour form it has always shown. */
  const clock24 = (d) => {
    try {
      return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...(zone ? { timeZone: zone } : {}) }).format(d);
    } catch {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  };
  const left = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
  };
  const shortLeft = (ms) => {
    const m = Math.max(0, Math.ceil(ms / 60000));
    return m >= 60 ? `${Math.floor(m / 60)}:${pad(m % 60)}` : `${m}m`;
  };

  // The cached set may be from yesterday; pick the entries that belong to today/tomorrow.
  function days() {
    if (!data) return null;
    const today = ymd(new Date());
    if (data.today?.date === today) return { today: data.today, tomorrow: data.tomorrow };
    if (data.tomorrow?.date === today) return { today: data.tomorrow, tomorrow: null };
    return null;
  }

  function nextPrayer(d, now) {
    for (const k of PRAYERS) {
      const t = at(d.today.date, d.today.times[k]);
      if (t > now) return { key: k, time: t };
    }
    if (d.tomorrow) return { key: 'fajr', time: at(d.tomorrow.date, d.tomorrow.times.fajr) };
    return null;
  }

  function renderList(d, next, now) {
    listEl.innerHTML = '';
    // in Ramadan the list starts with imsak (cached data from before may lack it)
    const order = isRamadan(d) && d.today.times.imsak ? ['imsak', ...ORDER] : ORDER;
    for (const k of order) {
      const t = at(d.today.date, d.today.times[k]);
      const row = document.createElement('div');
      row.className = 'pr-row';
      if (k === 'sunrise' || k === 'imsak') row.classList.add('sunrise');
      if (k === 'maghrib' && isRamadan(d)) row.classList.add('iftar');
      if (next && next.key === k && next.time.toDateString() === t.toDateString()) row.classList.add('next');
      else if (t <= now) row.classList.add('past');
      row.innerHTML = `<b>${NAMES[k]}</b><span dir="ltr">${clock(t)}</span>`;
      listEl.append(row);
    }
  }

  function remind(d, now) {
    for (const k of PRAYERS) {
      const diff = at(d.today.date, d.today.times[k]) - now;
      const id = `${d.today.date}-${k}-ev`;
      if (diff <= 0 && diff > -60000 && !fired.has(id)) {
        fired.add(id);
        window.dispatchEvent(new CustomEvent('island:adhan', { detail: { prayer: k } }));
      }
    }
    /* Note what this gate is below, not above: the `island:adhan` event in the loop before it
       stays unconditional. Muting a prayer silences its toast, its chime and its scene — the
       call to prayer itself is not something this app offers to turn off. */
    if (!alertsOn) return;
    for (const k of PRAYERS) {
      if (muted.has(k)) continue;
      const t = at(d.today.date, d.today.times[k]);
      const diff = t - now;
      const id = `${d.today.date}-${k}`;
      if (diff <= 0 && diff > -60000 && !fired.has(`${id}-now`)) {
        fired.add(`${id}-now`);
        note('🕌', `أذان ${NAMES[k]} ${clock(t)}`);
        chime();
        // Nova in her prayer cap on the rug; the plain toast when she's off or there's no room
        const iftar = k === 'maghrib' && isRamadan(d) ? ' · تقبّل الله صيامك' : '';
        const shown = feat('novaPrayer') && window.playScene?.({
          who: 'nova', props: ['cap', 'rug'], arms: 'fold', tone: 'gold', badge: '☾ الأذان', lang: 'ar',
          title: 'أَقِمْ صَلَاتَكَ', quran: true,
          sub: `حان الآن وقت صلاة <b>${NAMES[k]}</b><bdi dir="ltr">${clock(t)}</bdi>${iftar}`,
          ms: 45000,
        });
        if (!shown) {
          island.classList.add('prayer-alert');
          showToast('prayer', `حان الآن موعد صلاة ${NAMES[k]}`, clock(t), 0, 9000);
          setTimeout(() => island.classList.remove('prayer-alert'), 9200);
        }
      } else if (diff > 0 && diff <= SOON_MIN * 60000 && diff > (SOON_MIN - 1) * 60000 && !fired.has(`${id}-soon`)) {
        fired.add(`${id}-soon`);
        showToast('prayer-soon', `${NAMES[k]} بعد ${SOON_MIN} دقائق`, clock(t), 0, 5000);
      }
    }
  }

  // Ramadan: until maghrib count down to iftar, after it to the next imsak
  function ramadan(d, now) {
    const on = isRamadan(d) && d.today.times.imsak && feat('slidePrayer');
    $('.rmd-slide').hidden = !on;
    $('#pr-ramadan').hidden = !on;
    view.classList.toggle('ramadan', !!on);
    if (!on) return;
    const imsak = at(d.today.date, d.today.times.imsak);
    const iftar = at(d.today.date, d.today.times.maghrib);
    let label;
    let target;
    if (now >= imsak && now < iftar) {
      label = 'الإفطار';
      target = iftar;
    } else {
      label = 'الإمساك';
      target = now < imsak ? imsak : d.tomorrow?.times?.imsak ? at(d.tomorrow.date, d.tomorrow.times.imsak) : null;
    }
    if (!target) return;
    $('#i-rmd-name').textContent = label;
    $('#i-rmd-time').textContent = clock(target);
    $('#i-rmd-left').textContent = left(target - now);
    const ltr = (t) => `⁦${t}⁩`;
    $('#pr-ramadan').textContent = `رمضان كريم · ${label} ${ltr(clock(target))} · بعد ${ltr(left(target - now))}`;
  }

  // soft descending three-note bell (shared AudioContext, renderer.js playTones)
  const chime = () => playTones([[0, 784], [0.35, 659], [0.7, 523]], { peak: 0.18, attack: 0.03, decay: 1.4 });

  let lastListKey = '';
  function tick() {
    const d = days();
    zone = d?.today?.tz || '';
    view.classList.toggle('loading', !d);
    $('.pr-slide').hidden = !d;
    $('#v-pr-item').hidden = !d;
    if (!d) return;

    const now = new Date();
    const next = nextPrayer(d, now);
    if (next) {
      const ms = next.time - now;
      $('#pr-next-name').textContent = NAMES[next.key];
      $('#pr-count').textContent = left(ms);
      $('#pr-next-time').textContent = `${next.time.toDateString() === now.toDateString() ? 'اليوم' : 'غدًا'} ${clock(next.time)}`;
      $('#i-pr-name').textContent = NAMES[next.key];
      $('#i-pr-time').textContent = clock(next.time);
      $('#i-pr-left').textContent = left(ms);
      $('#v-pr-name').textContent = NAMES[next.key];
      $('#v-pr-left').textContent = shortLeft(ms);
    }
    $('#pr-hijri').textContent = d.today.hijri || '';
    ramadan(d, now);
    $('#pr-city').textContent = [data.city, d.today.method].filter(Boolean).join(' · ');

    // the list only changes when a prayer passes
    const key = `${d.today.date}-${next?.key}`;
    if (key !== lastListKey) {
      lastListKey = key;
      renderList(d, next, now);
      if (window.islandPrayer) emitPrayer();
    }
    remind(d, now);
  }

  /* ---- the whole page's state, for the Horizon panel (ui/src/pages/Prayer.jsx) ----
   *
   * Read-only, and that is the point. Everything with an effect — the reminders, the adhan
   * event, the chime, the scene, the ten-minutes-before toast — stays in this file and keeps
   * running whichever panel is on screen. The React page reimplementing any of it would fire
   * the adhan twice.
   *
   * It is also where the time arithmetic stays. `at()` turns "HH:MM" in the location's zone
   * into a real moment, which matters because the PC may be somewhere else entirely; a second
   * copy of that in the panel could disagree with the one that decides when to call the adhan,
   * and a prayer page that shows a different time from the call is the worst thing this app
   * could do.
   *
   * Computed on demand rather than pushed every second: the countdown changes every tick and
   * the panel is usually closed, so the panel asks when it is looking.
   *
   * WIDE is added by a build patch (nova-assets/build.rs) and is absent from the file as it sits
   * in the repository, so the labels fall back to the plain names when it is not there. */
  const label = (k) => (typeof WIDE !== 'undefined' ? WIDE : NAMES)[k];

  window.islandPrayer = () => {
    const d = days();
    if (!d) return null;
    const now = new Date();
    const next = nextPrayer(d, now);
    const order = isRamadan(d) && d.today.times.imsak ? ['imsak', ...ORDER] : ORDER;
    const rows = order.map((k) => {
      const t = at(d.today.date, d.today.times[k]);
      /* Compared as moments, not as dates. `at()` is deterministic, so today's fajr and
         tomorrow's fajr are simply different numbers — which sidesteps the question of whose
         calendar day to compare in, the PC's or the location's. (The rest of this file answers
         that with placeYmd, which a build patch adds and the repository file does not have.) */
      const isNext = !!next && next.key === k && +next.time === +t;
      return {
        key: k,
        name: label(k),
        time: clock(t),
        t24: clock24(t),
        // sunrise and imsak are markers in the day, not prayers; they are drawn quieter
        marker: k === 'sunrise' || k === 'imsak',
        iftar: k === 'maghrib' && isRamadan(d),
        /* Where it sits in the day, for the timeline. Taken straight off the "HH:MM" string
           because that IS minutes from midnight in the location's own zone — converting it to
           a moment and back would only risk landing on the wrong side of a day boundary. */
        min: (() => { const [h, mi] = d.today.times[k].split(':').map(Number); return h * 60 + mi; })(),
        state: isNext ? 'next' : t <= now ? 'past' : '',
        // markers are not prayed and not reminded, so they carry neither control
        muted: muted.has(k),
        done: done.keys.has(k),
      };
    });
    let ramadanLine = null;
    if (isRamadan(d) && d.today.times.imsak) {
      const imsak = at(d.today.date, d.today.times.imsak);
      const iftar = at(d.today.date, d.today.times.maghrib);
      const toIftar = now >= imsak && now < iftar;
      const target = toIftar ? iftar
        : now < imsak ? imsak
        : d.tomorrow?.times?.imsak ? at(d.tomorrow.date, d.tomorrow.times.imsak) : null;
      if (target) ramadanLine = { name: toIftar ? 'الإفطار' : 'الإمساك', time: clock(target), left: left(target - now) };
    }
    // a new day clears yesterday's ticks, whether or not anything wrote them away
    if (done.date !== d.today.date) done = { date: d.today.date, keys: new Set() };
    /* The call happening right now, if one is: within the window, not already marked prayed,
       and not snoozed. This is a reading of the same clock `remind()` uses, not a second
       schedule — nothing here decides when the adhan is, only whether to say so. */
    let adhan = null;
    for (const k of PRAYERS) {
      const t = at(d.today.date, d.today.times[k]);
      const age = now - t;
      if (age >= 0 && age < ADHAN_MIN * 60000 && !done.keys.has(k) && now >= snoozeUntil) {
        adhan = { key: k, name: label(k), time: clock(t), t24: clock24(t), muted: muted.has(k) };
      }
    }
    const mark = (k) => (d.today.times[k] ? { name: NAMES[k], time: clock(at(d.today.date, d.today.times[k])), t24: clock24(at(d.today.date, d.today.times[k])) } : null);
    return {
      adhan,
      // the two that bracket the day but are not prayed, shown on the card rather than the list
      imsak: mark('imsak'),
      sunrise: mark('sunrise'),
      city: data?.city || '',
      method: d.today.method || '',
      hijri: d.today.hijri || '',
      // the same scale for the "now" marker: the clock where the times are, not where the PC is
      nowMin: (() => {
        try {
          const p = new Intl.DateTimeFormat('en-US', { hourCycle: 'h23', hour: 'numeric', minute: 'numeric', ...(zone ? { timeZone: zone } : {}) })
            .formatToParts(now).reduce((o, x) => (o[x.type] = Number(x.value), o), {});
          return p.hour * 60 + p.minute;
        } catch { return now.getHours() * 60 + now.getMinutes(); }
      })(),
      alerts: alertsOn,
      ramadan: ramadanLine,
      next: next && {
        /* How far through the gap you are, for the ring. Measured from the prayer before it,
           not from midnight: the ring is "how much of this wait is gone", and the wait starts
           at the last call. Before Fajr the previous one is yesterday's Isha, which is not in
           today's table — today's Isha minus a day is within a minute or two of it and the
           ring is a picture, not a clock. */
        frac: (() => {
          let prev = null;
          for (const k of PRAYERS) { const t = at(d.today.date, d.today.times[k]); if (t <= now) prev = t; }
          if (!prev) prev = new Date(at(d.today.date, d.today.times.isha) - 864e5);
          const span = next.time - prev;
          return span > 0 ? Math.min(1, Math.max(0, (now - prev) / span)) : 0;
        })(),
        key: next.key,
        name: label(next.key),
        time: clock(next.time),
        t24: clock24(next.time),
        // today's entry for this prayer is the same moment; tomorrow's fajr is not
        today: +next.time === +at(d.today.date, d.today.times[next.key]),
        left: left(next.time - now),
      },
      rows,
    };
  };
  window.islandPrayerSnooze = (min = 5) => {
    snoozeUntil = Date.now() + min * 60000;
    emitPrayer();
  };
  window.islandPrayerMute = (k, on) => {
    if (on) muted.add(k); else muted.delete(k);
    saveMuted();
    emitPrayer();
  };
  window.islandPrayerDone = (k, on) => {
    if (on) done.keys.add(k); else done.keys.delete(k);
    saveDone();
    emitPrayer();
  };

  /* Fired when the data itself changes, not every second: the panel reads the countdown on its
     own clock, and an event a second with nothing listening is a second of nothing. */
  // a declaration, not a const: it is called from the bell handler and from tick(), both of
  // which appear above this line, and a const would put it in the temporal dead zone for them
  function emitPrayer() { window.dispatchEvent(new CustomEvent('island:prayer')); }

  // for the morning card: the next prayer as text
  window.nextPrayerText = () => {
    const d = days();
    if (!d) return '';
    const now = new Date();
    const n = nextPrayer(d, now);
    return n ? `${NAMES[n.key]} ${clock(n.time)}` : '';
  };

  bridge.onPrayer((p) => {
    data = p;
    lastListKey = '';
    tick();
  });
  bridge.prayerSnapshot().then((p) => {
    if (p && !data) {
      data = p;
      tick();
    }
  });
  setInterval(tick, 1000);
  tick();
})();
