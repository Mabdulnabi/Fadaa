/* The glyph on each settings row.
 *
 * The 1.12.9 window gives every row its own small icon, and an icon is the fastest way back to a
 * row you have already seen once -- you remember the shape before you remember the wording. The
 * map is by the key the row already carries (data-feature and friends), so nothing in the markup
 * has to learn about icons; a row with no entry simply keeps its space, which keeps the column of
 * names straight whatever is or is not drawn beside it.
 */
(() => {
  const P = {
    globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3a15 15 0 0 1 4 9 15 15 0 0 1-4 9 15 15 0 0 1-4-9 15 15 0 0 1 4-9z',
    power: 'M12 2v10M18.4 6.6a9 9 0 1 1-12.8 0',
    keys: 'M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.7 0-1 .8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2zM7.5 12h.01M10.5 8h.01M15 8h.01',
    island: 'M7 8h10a4 4 0 0 1 0 8H7a4 4 0 0 1 0-8z',
    browser: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM3 9h18',
    taskbar: 'M3 4h18a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM2 16h20M6 19h4',
    click: 'M9 9l5 12 1.8-5.2L21 14zM7.2 2.2 8 5.1M5.1 8l-2.9-.8M14 4.1 12 6M6 12l-1.9 2',
    refresh: 'M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5',
    screen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    moon: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
    gauge: 'M22 12h-4l-3 9L9 3l-3 9H2',
    battery: 'M4 7h13a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM22 11v2',
    clip: 'M11 9h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
    down: 'M12 3v12M7 11l5 5 5-5M4 20h16',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    media: 'M9 18V5l12-2v13M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6M18 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
    cam: 'M23 7l-7 5 7 5zM1 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H1z',
    pin: 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
    paint: 'M12 22a10 10 0 1 1 10-10c0 2.8-2.2 4-4.5 4H15a2 2 0 0 0-1.5 3.3A1.6 1.6 0 0 1 12 22Z',
    link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L11.8 5.2M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
    shield: 'M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z',
  };
  const BY_KEY = {
    prefsLang: 'globe', lang: 'globe', startWithWindows: 'power', desktopIcon: 'keys', hotkey: 'keys',
    clock24: 'clock', theme: 'paint', shown: 'island', orient: 'island',
    browser: 'browser', taskbarView: 'taskbar', clickOpen: 'click',
    autoUpdate: 'refresh', hideFullscreen: 'screen', resetPosition: 'pin',
    barWide: 'island', slideClock: 'clock', slideStats: 'gauge', slidePrayer: 'moon',
    mediaPill: 'media', mediaTitle: 'media', trackPeek: 'media',
    noBlur: 'paint', noAnimations: 'paint', glassFreeze: 'paint',
    batterySaver: 'battery', batterySaverAt: 'battery', battery: 'battery',
    news: 'bell', kbdToast: 'bell', capsToast: 'bell', screenshotToast: 'cam',
    shotAutoShelf: 'folder', camMic: 'cam', clipboard: 'clip', clipWatch: 'clip',
    downloads: 'down', folderDownloads: 'folder', dlToasts: 'down',
    novaEyes: 'eye', najmEyes: 'eye', novaPrayer: 'moon', novaFocus: 'moon',
    adhan: 'moon', prayer: 'moon', dhikr: 'moon',
    tabMedia: 'media', tabApps: 'island', tabShelf: 'folder',
  };
  const svg = (d) =>
    `<i class="r-ico" aria-hidden="true"><svg viewBox="0 0 24 24">${d
      .split('M')
      .filter(Boolean)
      .map((p) => `<path d="M${p}"/>`)
      .join('')}</svg></i>`;

  function key(row) {
    const el = row.querySelector('[data-feature],[data-general],[data-num]') || row;
    return (
      el.dataset?.feature ||
      el.dataset?.general ||
      el.dataset?.num ||
      row.dataset?.generalAction ||
      (row.querySelector('[data-browser]') && 'browser') ||
      (row.querySelector('[data-orient]') && 'orient') ||
      (row.querySelector('[data-lang]') && 'lang') ||
      ''
    );
  }

  /* The window says what it is, not what the app is called -- the app's name is on the island all
     day, and here the one useful word is the one the title bar can give: Settings. */
  function title() {
    const b = document.querySelector('.brand b');
    if (b) b.textContent = document.documentElement.lang === 'ar' ? '\u0627\u0644\u0625\u0639\u062f\u0627\u062f\u0627\u062a' : 'Settings';
  }

  /* Settings > General > "Bring the island back". The island can be dragged onto the taskbar
     and is then not on screen to be dragged off it; this is the way back that is written down
     somewhere a person actually looks. */
  function back() {
    const b = document.querySelector('#island-back');
    if (!b || b.dataset.wired) return;
    b.dataset.wired = '1';
    b.addEventListener('click', () => {
      (window.prefs || window.api || {}).islandBack?.();
      const was = b.textContent;
      b.textContent = document.documentElement.lang === 'ar' ? 'رجعت' : 'Done';
      b.disabled = true;
      setTimeout(() => {
        b.textContent = was;
        b.disabled = false;
      }, 1400);
    });
  }

  function paint() {
    back();
    title();
    for (const row of document.querySelectorAll('.row:not(.col):not(.folder)')) {
      if (row.querySelector('.r-ico')) continue;
      const name = BY_KEY[key(row)];
      if (!name) continue;
      row.insertAdjacentHTML('afterbegin', svg(P[name]));
    }
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', paint);
  else paint();
})();
