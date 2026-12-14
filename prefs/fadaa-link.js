/* Settings › Link, for the فضاء Link plugin.
 *
 * The page is a plugin's page, so it is only there while the plugin is: the tab and the section
 * come and go with it, the same way the island's tab and the window do. A settings page for
 * something that has been removed is a page whose switches do nothing.
 *
 * (1.8.7) Everything فضاء Link has is here now. It used to be split: three switches on this page
 * and a window of its own for the devices, the pairing code and what had arrived -- so the one
 * button on this page did nothing but send the person somewhere else. A second window for one row
 * of digits and a list of files was never worth the trip, and two places to look for the same
 * feature is one too many. The window is gone; this page is فضاء Link.
 */
(() => {
  const api = window.api || window.prefs || {};

  /* The page's own words. prefs-i18n.js translates what is written in the HTML; everything this
     file puts on screen it has to say itself, so it says it here, in the one place. */
  const AR = {
    'No device linked yet.': 'لم يُربط أي جهاز بعد.',
    'Only on your Wi-Fi, encrypted, no account': 'على شبكتك فقط، مشفّر، دون حساب',
    "Fadaa links again by itself when it's back on this Wi-Fi.": 'يعود فضاء إلى الربط تلقائياً عند رجوع الجهاز إلى هذه الشبكة.',
    'Click to connect': 'اضغط للاتصال',
    'Not connected': 'غير متصل',
    'Looking for your PCs…': 'جارٍ البحث عن حواسيبك…',
    'Waiting for the device to say how it is…': 'بانتظار أن يرسل الجهاز حالته…',
    'Both numbers match, link them': 'الرقمان متطابقان، اربطهما',
    'No other Fadaa on this network': 'لم يُعثر على فضاء آخر على هذه الشبكة',
    'A phone connects with the QR code; this is for another PC': 'الهاتف يتّصل برمز QR؛ وهذا لحاسوب آخر',
    'Not there any more': 'لم يعد في مكانه',
    Open: 'فتح',
    Folder: 'المجلد',
    Copy: 'نسخ',
    Note: 'ملاحظة',
    Remove: 'إزالة',
  };
  const t = (en) => (document.documentElement.lang === 'ar' && AR[en]) || en;
  const $ = (s) => document.querySelector(s);
  let state = {};

  function showing(on) {
    const nav = $('#nav-link');
    const page = $('#link');
    if (nav) nav.hidden = !on;
    if (page && !on && page.classList.contains('on')) {
      // the page being looked at has just gone: back to General rather than a blank frame
      document.querySelector('a[data-page="general"]')?.click();
    }
  }

  /* Pairing looks for other PCs running فضاء and finds them by multicast; a phone will never be
     one of them, and searching forever reads as broken. After a few seconds of nothing it says so
     rather than spinning. */
  let searchFrom = 0;
  function searchedLongEnough() {
    if (!searchFrom) {
      searchFrom = Date.now();
      setTimeout(draw, 6200);
      return false;
    }
    return Date.now() - searchFrom > 6000;
  }

  function drawPairing() {
    const box = $('#link-pairing');
    if (!box) return;
    const pending = state.pending;
    if (!state.pairing && !pending) searchFrom = 0;
    box.hidden = !state.pairing && !pending;
    $('#link-code').textContent = pending ? pending.code : '';
    if (pending) {
      $('#link-looking').textContent = pending.name;
      $('#link-waiting').textContent = t(pending.mine ? 'Waiting for the device to say how it is…' : 'Both numbers match, link them');
      $('#link-confirm').hidden = !!pending.mine;
    } else {
      const empty = state.pairing && searchedLongEnough();
      $('#link-looking').textContent = t(empty ? 'No other Fadaa on this network' : 'Looking for your PCs…');
      $('#link-waiting').textContent = state.note || t(empty ? 'A phone connects with the QR code; this is for another PC' : 'Waiting for the device to say how it is…');
      $('#link-confirm').hidden = true;
    }
  }

  function draw() {
    drawPairing();
    const paired = state.paired || [];
    const d = paired[0];
    const name = $('#link-device');
    const line = $('#link-state');
    const off = $('#link-unpair');
    const go = $('#link-connect');
    if (!name || !line || !off) return;
    if (go) go.hidden = !d || !!d.live || !d.online;
    if (d) go && (go.dataset.id = d.id);
    if (!d) {
      name.textContent = t('No device linked yet.');
      line.textContent = t('Only on your Wi-Fi, encrypted, no account');
      off.hidden = true;
      return;
    }
    name.textContent = d.name;
    line.textContent = t(d.live ? "Fadaa links again by itself when it's back on this Wi-Fi." : d.online ? 'Click to connect' : 'Not connected');
    off.hidden = false;
    off.dataset.id = d.id;
  }

  async function plugins() {
    const r = await api.plugins?.();
    const all = Array.isArray(r?.plugins) ? r.plugins : [];
    const me = all.find((p) => p.id === 'fadaa-link');
    showing(!!me && !!me.installed && me.enabled !== false);
  }

  /* ---- what arrived ----
   *
   * The same grid the island draws, in the one place that has room for it. Each thing is a tile
   * with the glyph for what it is, and under it the verbs for that thing alone: a file opens or
   * is shown in its folder, a text is copied again or kept as a note. The app refuses any path it
   * did not write itself, so what this page can open is not this page's decision.
   */
  const G = {
    file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6',
    image: 'M4 4h16v16H4zM9 10a1.6 1.6 0 1 1-3.2 0A1.6 1.6 0 0 1 9 10zM20 15l-5.5-5L4 20',
    music: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    video: 'M4 5h11v14H4zM15 10l5-3v10l-5-3',
    zip: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M10 6h2M10 10h2M10 14h2',
    pdf: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 15h8',
    text: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 8h10M7 12h10M7 16h6',
    gone: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
    open: 'M15 3h6v6M10 14 21 3M21 14v7H3V3h7',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    copy: 'M9 9h11v12H9zM5 15H4V3h12v1',
    note: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
    x: 'M18 6 6 18M6 6l12 12',
    tick: 'M20 6 9 17l-5-5',
  };
  const EXT = [
    [/\.(png|jpe?g|gif|webp|bmp|heic|svg)$/i, 'image'],
    [/\.(mp3|wav|m4a|flac|ogg|opus)$/i, 'music'],
    [/\.(mp4|mov|mkv|avi|webm)$/i, 'video'],
    [/\.(zip|rar|7z|tar|gz)$/i, 'zip'],
    [/\.pdf$/i, 'pdf'],
  ];
  const size = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const clock = (at) => new Date(at || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  function pic(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', G[name] || G.file);
    svg.append(path);
    return svg;
  }

  function doer(name, label, run) {
    const b = document.createElement('button');
    b.className = `act${name === 'x' ? ' danger' : ''}`;
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.append(pic(name));
    b.addEventListener('click', async () => {
      if ((await run()) === false) return;
      b.replaceChildren(pic('tick'));
      b.disabled = true;
      setTimeout(() => {
        b.replaceChildren(pic(name));
        b.disabled = false;
      }, 1100);
    });
    return b;
  }

  let got = [];

  function drawInbox() {
    const box = $('#link-inbox');
    if (!box) return;
    box.textContent = '';
    $('#link-inbox-empty').hidden = got.length > 0;
    $('#link-inbox-clear').hidden = got.length === 0;

    for (const it of got) {
      const gone = it.kind === 'file' && it.here === false;
      const kind = gone ? 'gone' : it.kind !== 'file' ? 'text' : (EXT.find(([re]) => re.test(it.name || '')) || [, 'file'])[1];

      const tile = document.createElement('div');
      tile.className = `tile${gone ? ' off' : ''}`;

      const ico = document.createElement('div');
      ico.className = 'tile-ico';
      ico.append(pic(kind));
      tile.append(ico);

      const b = document.createElement('b');
      b.textContent = (it.name || '').split('\n')[0] || '…';
      b.dir = 'auto';
      b.title = it.name || '';
      const small = document.createElement('small');
      // Latin and digits all the way through: in an Arabic page the bidi algorithm reorders
      // "2.3 MB · 6:16 PM" into nonsense unless the line is called what it is
      small.dir = gone ? 'auto' : 'ltr';
      small.textContent = gone ? t('Not there any more') : it.kind === 'file' ? `${size(it.bytes || 0)} · ${clock(it.at)}` : clock(it.at);
      tile.append(b, small);

      const acts = document.createElement('div');
      acts.className = 'acts';
      if (it.kind === 'file') {
        if (!gone) {
          acts.append(doer('open', t('Open'), () => (api.receiveOpen?.(it.path), false)));
          acts.append(doer('folder', t('Folder'), () => (api.receiveReveal?.(it.path), false)));
        }
      } else {
        acts.append(doer('copy', t('Copy'), () => api.receiveToClip?.(it.text || it.name || '')));
        acts.append(doer('note', t('Note'), () => api.receiveToNote?.(it.text || it.name || '')));
      }
      acts.append(doer('x', t('Remove'), () => (Promise.resolve(api.receiveForget?.(it.id)).then(loadInbox), false)));
      tile.append(acts);
      box.append(tile);
    }
  }

  async function loadInbox() {
    const r = (await api.receiveInbox?.()) || {};
    got = Array.isArray(r.items) ? r.items : [];
    drawInbox();
  }

  function inboxStart() {
    const wrap = $('#link-inbox-wrap');
    if (wrap) wrap.hidden = false;
    $('#link-inbox-clear')?.addEventListener('click', async () => {
      await api.receiveClear?.();
      loadInbox();
    });
    loadInbox();
    api.onReceive?.(() => loadInbox());
  }

  function start() {
    $('#link-pair')?.addEventListener('click', () => api.linkPair?.());
    $('#link-confirm')?.addEventListener('click', () => api.linkPairConfirm?.());
    $('#link-cancel')?.addEventListener('click', () => api.linkPairCancel?.());
    $('#link-connect')?.addEventListener('click', (e) => api.linkConnect?.(e.currentTarget.dataset.id));
    inboxStart();
    $('#link-unpair')?.addEventListener('click', (e) => api.linkUnpair?.(e.currentTarget.dataset.id));
    api.onLink?.((s) => {
      state = s || {};
      draw();
    });
    Promise.resolve(api.linkState?.()).then((s) => {
      state = s || {};
      draw();
    });
    plugins();
    api.onPlugins?.(() => plugins());
  }

  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start);
  else start();
})();
