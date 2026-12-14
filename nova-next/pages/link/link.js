/* The فضاء Link window.
 *
 * Everything the page knows arrives as one state object from the app, and the page draws that
 * and nothing else: there is no second copy of who is paired, what is online, or what the code
 * is. A device list that disagrees with the sockets would be worse than no list.
 *
 * The wording is the wording Fadaa already ships for this, in both languages, down to the
 * ellipses. It is the same idea the person has already read once; changing the words here would
 * only make them wonder whether it is the same thing.
 */
const api = window.link || {};
const $ = (s) => document.querySelector(s);

const AR = {
  title: 'الربط',
  sub: 'هاتفك وهذا الحاسوب على شبكة Wi-Fi نفسها: ما تنسخه وملفاتك، في الاتجاهين.',
  none: 'لم يُربط أي جهاز بعد.',
  noneSub: 'للهاتف استخدم رمز QR من «الاستقبال». وهذا الزر لحاسوب آخر يعمل عليه فضاء على الشبكة نفسها.',
  pair: 'اربط حاسوباً آخر',
  pairAnother: 'اربط حاسوباً آخر',
  devices: 'لا توجد أجهزة مقترنة بعد',
  add: 'إضافة جهاز',
  addSub: 'حاسوب آخر يعمل عليه فضاء، على الشبكة نفسها',
  looking: 'جارٍ البحث عن حواسيبك…',
  waiting: 'بانتظار أن يرسل الجهاز حالته…',
  confirm: 'الرقمان متطابقان، اربط',
  unlink: 'فك الربط',
  send: 'أرسل ما نسخته',
  clip: 'الحافظة في الاتجاهين',
  clipSub: 'ما تنسخه هنا يصل إلى أجهزتك، والعكس',
  inbox: 'الوارد',
  inboxEmpty: 'لم يصل شيء بعد',
  notFound: 'لم يُعثر على فضاء آخر على هذه الشبكة',
  notFoundSub: 'الهاتف يتصل برمز QR؛ وهذا الزر لحاسوب آخر',
  forget: 'إزالة',
  open: 'فتح',
  showIn: 'المجلد',
  copy: 'نسخ',
  toNote: 'ملاحظة',
  gone: 'لم يعد في مكانه',
  clearList: 'مسح القائمة',
  copied: 'نُسخ',
  noted: 'حُفظ',
  files: 'أرسل ملفات',
  filesSub: 'ملفات أجهزتك',
  drop: 'أفلتها هنا',
  off: 'غير متصل',
  click: 'اضغط للاتصال',
  connecting: 'جارٍ الاتصال…',
  disconnecting: 'جارٍ الفصل…',
  foot: 'على شبكتك فقط، مشفّر، دون حساب',
  again: 'فضاء يعيد الربط من تلقاء نفسه عندما يعود إلى شبكة Wi-Fi هذه.',
};

const EN = {
  title: 'Fadaa Link',
  sub: 'Your phones and tablets and this PC, on the same Wi-Fi',
  none: 'No device linked yet.',
  noneSub: 'For a phone, use the QR code under Receive. This button is for another PC running Fadaa, on the same network.',
  pair: 'Link another PC',
  pairAnother: 'Link another PC',
  devices: 'No paired devices yet',
  add: 'Add a device',
  addSub: 'Another PC running Fadaa, on the same network',
  looking: 'Looking for your devices…',
  waiting: 'Waiting for the device to say how it is…',
  confirm: 'Link a phone or a tablet',
  unlink: 'Unlink',
  send: 'Send what I copied',
  clip: 'Clipboard both ways',
  clipSub: 'What you copy here goes to your devices, and back',
  inbox: 'What arrived',
  inboxEmpty: 'Nothing has arrived yet',
  notFound: 'No other Fadaa on this network',
  notFoundSub: 'A phone connects with the QR code; this is for another PC',
  forget: 'Remove',
  open: 'Open',
  showIn: 'Folder',
  copy: 'Copy',
  toNote: 'Note',
  gone: 'Not there any more',
  clearList: 'Clear the list',
  copied: 'Copied',
  noted: 'Saved to Mini Note',
  files: 'Send files',
  filesSub: 'Files from your devices',
  drop: 'Let go here',
  off: 'Not connected',
  click: 'Click to connect',
  connecting: 'Connecting…',
  disconnecting: 'Disconnecting…',
  foot: 'Only on your Wi-Fi, encrypted, no account',
  again: "Fadaa links again by itself when it's back on this Wi-Fi.",
};

let T = EN;
let state = {};

function language(lang) {
  const ar = lang === 'ar';
  T = ar ? AR : EN;
  document.documentElement.lang = ar ? 'ar' : 'en';
  document.documentElement.dir = ar ? 'rtl' : 'ltr';
  $('#t-title').textContent = T.title;
  $('#t-sub').textContent = T.sub;
  $('#t-none').textContent = T.none;
  $('#t-none-sub').textContent = T.noneSub;
  $('#pair').textContent = T.pair;
  $('#pair2').textContent = T.pairAnother;
  $('#t-add').textContent = T.add;
  $('#t-add-sub').textContent = T.addSub;
  $('#t-looking').textContent = T.looking;
  $('#t-waiting').textContent = T.waiting;
  $('#confirm').textContent = T.confirm;
  $('#cancel').textContent = T.unlink;
  $('#t-send').textContent = T.send;
  $('#t-clip').textContent = T.clip;
  $('#t-clip-sub').textContent = T.clipSub;
  $('#t-files').textContent = T.files;
  $('#t-files-sub').textContent = T.filesSub;
  $('#send-clip').textContent = T.send;
  $('#send-files').textContent = T.files;
  $('#t-drop').textContent = T.drop;
  $('#t-inbox').textContent = T.inbox;
  $('#inbox-clear').textContent = T.clearList;
  $('#foot').textContent = T.foot;
}

/* What the status line under a device says. "Click to connect" is only ever offered for a device
   that is actually on this Wi-Fi: offering it for one that is not would be a button that cannot
   work, and the person would reasonably read that as the feature being broken. */
function says(d) {
  if (d.live) return state.status === 'disconnecting' ? T.disconnecting : T.again;
  if (state.status === 'connecting') return T.connecting;
  return d.online ? T.click : T.off;
}

const bytes = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

let searchFrom = 0;

/* Long enough that a PC that is there has answered, short enough that a person has not yet
   decided the window is dead. */
function searchedLongEnough() {
  if (!searchFrom) {
    searchFrom = Date.now();
    setTimeout(draw, 6200);
    return false;
  }
  return Date.now() - searchFrom > 6000;
}

function draw() {
  if (!state.pairing) searchFrom = 0;
  const paired = state.paired || [];
  const pending = state.pending;
  const live = !!state.live;

  $('#pairing').hidden = !state.pairing && !pending;
  $('#blank').hidden = paired.length > 0 || state.pairing || !!pending;
  $('#devices').hidden = paired.length === 0 || !!pending;
  $('#send').hidden = !live;

  if (pending) {
    $('#code').textContent = pending.code;
    $('#t-looking').textContent = pending.name;
    $('#t-waiting').textContent = pending.mine ? T.waiting : T.confirm;
    $('#confirm').hidden = pending.mine;
  } else {
    $('#code').textContent = '';
    /* Searching forever reads as broken, and the complaint is fair: this button looks for other
       PCs running فضاء, and a phone will never be one of them. So after a few seconds of finding
       nothing it says that, instead of spinning. */
    const empty = state.pairing && searchedLongEnough();
    $('#t-looking').textContent = empty ? T.notFound : T.looking;
    $('#t-waiting').textContent = state.note || (empty ? T.notFoundSub : T.waiting);
    $('#confirm').hidden = true;
  }

  const list = $('#list');
  list.textContent = '';
  $('#t-devices').textContent = paired.length ? T.add : T.devices;
  for (const d of paired) {
    const row = document.createElement('div');
    row.className = 'row';

    const dot = document.createElement('i');
    dot.className = `dot${d.live ? ' live' : d.online ? ' online' : ''}`;
    row.append(dot);

    const txt = document.createElement('div');
    txt.className = 'txt';
    const b = document.createElement('b');
    b.textContent = d.name;
    b.dir = 'auto';
    const small = document.createElement('small');
    small.textContent = says(d);
    txt.append(b, small);
    row.append(txt);

    if (!d.live && d.online) {
      const go = document.createElement('button');
      go.className = 'btn';
      go.type = 'button';
      go.textContent = T.click;
      go.addEventListener('click', () => api.connect(d.id));
      row.append(go);
    }
    const off = document.createElement('button');
    off.className = 'btn danger';
    off.type = 'button';
    off.textContent = T.unlink;
    off.addEventListener('click', () => api.unpair(d.id));
    row.append(off);

    list.append(row);
  }

  const last = state.last;
  $('#last-wrap').hidden = !last;
  if (last) {
    $('#last-text').textContent = last.text || '';
    $('#last-sub').textContent = last.kind === 'file' ? bytes(last.bytes || 0) : T.clipSub;
  }
}

async function refresh() {
  state = (await api.state?.()) || {};
  draw();
}

/* A file dropped on a web page has no path to give — that is the browser, not this app, and it
   is the right way round. So the bytes themselves come across and the app writes them; a file
   too big for that is a job for the picker, which hands the app a path instead. */
const DROP_MAX = 64 * 1024 * 1024;

function base64(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}

async function dropped(files) {
  for (const f of Array.from(files).slice(0, 20)) {
    if (f.size === 0 || f.size > DROP_MAX) continue;
    await api.sendBlob?.(f.name, base64(await f.arrayBuffer()));
  }
}

function wire() {
  $('#close').addEventListener('click', () => api.window('close'));
  $('#min').addEventListener('click', () => api.window('minimize'));
  $('#pair').addEventListener('click', () => api.pair());
  $('#pair2').addEventListener('click', () => api.pair());
  $('#confirm').addEventListener('click', () => api.pairConfirm());
  $('#cancel').addEventListener('click', () => api.pairCancel());
  $('#send-clip').addEventListener('click', () => api.sendClip());
  $('#send-files').addEventListener('click', () => api.sendFiles());
  $('#last').addEventListener('click', () => state.last?.path && api.reveal(state.last.path));

  const drop = $('#drop');
  const over = (on) => (e) => {
    e.preventDefault();
    drop.classList.toggle('over', on);
  };
  for (const el of [drop, document.body]) {
    el.addEventListener('dragover', over(true));
    el.addEventListener('dragleave', over(false));
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      drop.classList.remove('over');
      if (e.dataTransfer?.files?.length) dropped(e.dataTransfer.files);
    });
  }
}

/* What arrived, and what can be done with it.
 *
 * Kept apart from `state`: the device state is about who is connected right now, and this is
 * about things that are already here and stay here. A file opens or is shown in its folder, and
 * the app refuses any path it did not write itself, so what the page can open is not the page's
 * decision. A text can be copied again -- the clipboard took it when it landed, but a clipboard
 * is one deep -- or kept as a note, which is the one of the two that survives the next copy.
 *
 * A grid of tiles rather than a list of rows: what arrived is a set of things to pick from, and
 * a thing you pick from is easier to find by its shape than by reading a column of names. The
 * verbs sit together under each tile as glyphs, so the tile is the thing and the strip under it
 * is everything you can do to it.
 */
const P = {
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

const KIND = [
  [/\.(png|jpe?g|gif|webp|bmp|heic|svg)$/i, 'image'],
  [/\.(mp3|wav|m4a|flac|ogg|opus)$/i, 'music'],
  [/\.(mp4|mov|mkv|avi|webm)$/i, 'video'],
  [/\.(zip|rar|7z|tar|gz)$/i, 'zip'],
  [/\.pdf$/i, 'pdf'],
];

function glyph(name, cls = 'g') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', cls);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', P[name] || P.file);
  svg.append(path);
  return svg;
}

let inbox = [];

/* One verb. The glyph is the whole button, so the word lives in the tooltip and in the label a
   screen reader reads -- and in `said`, which swaps the glyph for a tick just long enough to be
   believed, because a copy that looks like nothing happened gets pressed twice. */
function verb(name, label, onClick, danger) {
  const b = document.createElement('button');
  b.className = `act${danger ? ' danger' : ''}`;
  b.type = 'button';
  b.title = label;
  b.setAttribute('aria-label', label);
  b.append(glyph(name));
  b.addEventListener('click', async () => {
    const done = await onClick();
    if (done === false) return;
    b.replaceChildren(glyph('tick'));
    b.disabled = true;
    setTimeout(() => {
      b.replaceChildren(glyph(name));
      b.disabled = false;
    }, 1100);
  });
  return b;
}

function kindOf(it) {
  if (it.kind !== 'file') return 'text';
  if (it.here === false) return 'gone';
  const m = KIND.find(([re]) => re.test(it.name || ''));
  return m ? m[1] : 'file';
}

function when(at) {
  return new Date(at || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function drawInbox() {
  $('#inbox-wrap').hidden = false;
  const box = $('#inbox');
  box.textContent = '';
  $('#inbox-clear').hidden = inbox.length === 0;
  $('#inbox-empty').hidden = inbox.length > 0;
  $('#inbox-empty').textContent = T.inboxEmpty;

  for (const it of inbox) {
    const kind = kindOf(it);
    const tile = document.createElement('div');
    tile.className = `tile${kind === 'gone' ? ' off' : ''}`;

    const ico = document.createElement('div');
    ico.className = 'tile-ico';
    ico.append(glyph(kind));
    tile.append(ico);

    const b = document.createElement('b');
    b.textContent = (it.name || '').split('\n')[0] || '…';
    b.dir = 'auto';
    b.title = it.name || '';
    const small = document.createElement('small');
    // "2.3 MB · 6:16 PM" is Latin and digits all the way through: in an Arabic paragraph the
    // bidi algorithm reorders it into nonsense unless the line is called what it is
    small.dir = kind === 'gone' ? 'auto' : 'ltr';
    small.textContent = kind === 'gone' ? T.gone : it.kind === 'file' ? `${bytes(it.bytes || 0)} · ${when(it.at)}` : when(it.at);
    tile.append(b, small);

    const acts = document.createElement('div');
    acts.className = 'acts';
    if (it.kind === 'file') {
      if (kind !== 'gone') {
        acts.append(verb('open', T.open, () => (api.openFile?.(it.path), false)));
        acts.append(verb('folder', T.showIn, () => (api.revealFile?.(it.path), false)));
      }
    } else {
      acts.append(verb('copy', T.copy, () => api.copy?.(it.text || it.name || '')));
      acts.append(verb('note', T.toNote, () => api.toNote?.(it.text || it.name || '')));
    }
    acts.append(verb('x', T.forget, () => (api.forget?.(it.id).then(loadInbox), false), true));
    tile.append(acts);
    box.append(tile);
  }
}

async function loadInbox() {
  const r = (await api.inbox?.()) || {};
  inbox = Array.isArray(r.items) ? r.items : [];
  drawInbox();
}

async function main() {
  wire();
  const d = (await api.data?.()) || {};
  language(d.lang || new URLSearchParams(location.search).get('lang') || 'en');
  state = d.state || {};
  draw();
  api.onState?.((s) => {
    state = s || {};
    draw();
  });
  await loadInbox();
  // the app says when something lands, so the list is right without being asked again
  api.onReceive?.(() => loadInbox());
  $('#inbox-clear').addEventListener('click', async () => {
    await api.clearInbox?.();
    loadInbox();
  });
  // the app sends every change; this is only in case one is missed while the window was opening
  setInterval(refresh, 5000);
}

main();
