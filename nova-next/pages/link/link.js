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
  noneSub: 'شغّله لربط هاتفك: ما تنسخه وملفاتك يصلان في الاتجاهين.',
  pair: 'اربط هاتفاً',
  pairAnother: 'اربط جهازاً آخر',
  devices: 'لا توجد أجهزة مقترنة بعد',
  add: 'إضافة جهاز',
  addSub: 'على شبكتك فقط، مشفّر، دون حساب',
  looking: 'جارٍ البحث عن أجهزتك…',
  waiting: 'بانتظار أن يرسل الجهاز حالته…',
  confirm: 'اربط هاتفاً أو جهازاً لوحياً',
  unlink: 'فك الربط',
  send: 'أرسل ما نسخته',
  clip: 'الحافظة في الاتجاهين',
  clipSub: 'ما تنسخه هنا يصل إلى أجهزتك، والعكس',
  inbox: 'اللي وصل',
  inboxEmpty: 'لسه ماوصلش حاجة',
  open: 'فتح',
  showIn: 'افتح مكانه',
  copy: 'نسخ',
  toNote: 'للملاحظات',
  gone: 'الملف مش موجود مكانه',
  clearList: 'امسح القائمة',
  copied: 'اتنسخ',
  noted: 'اتحفظ في الملاحظات',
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
  noneSub: 'Turn it on to link your phone: what you copy and your files go both ways.',
  pair: 'Link a phone',
  pairAnother: 'Link another device',
  devices: 'No paired devices yet',
  add: 'Add a device',
  addSub: 'Only on your Wi-Fi, encrypted, no account',
  looking: 'Looking for your devices…',
  waiting: 'Waiting for the device to say how it is…',
  confirm: 'Link a phone or a tablet',
  unlink: 'Unlink',
  send: 'Send what I copied',
  clip: 'Clipboard both ways',
  clipSub: 'What you copy here goes to your devices, and back',
  inbox: 'What arrived',
  inboxEmpty: 'Nothing has arrived yet',
  open: 'Open',
  showIn: 'Show in folder',
  copy: 'Copy',
  toNote: 'To Mini Note',
  gone: 'The file is not there any more',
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

function draw() {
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
    $('#t-looking').textContent = T.looking;
    $('#t-waiting').textContent = state.note || T.waiting;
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
 */
let inbox = [];

function said(button, word) {
  const was = button.textContent;
  button.textContent = word;
  button.disabled = true;
  setTimeout(() => {
    button.textContent = was;
    button.disabled = false;
  }, 1200);
}

function act(label, onClick, cls = 'btn') {
  const b = document.createElement('button');
  b.className = cls;
  b.type = 'button';
  b.textContent = label;
  b.addEventListener('click', () => onClick(b));
  return b;
}

function drawInbox() {
  $('#inbox-wrap').hidden = false;
  const box = $('#inbox');
  box.textContent = '';
  $('#inbox-clear').hidden = inbox.length === 0;

  if (!inbox.length) {
    const row = document.createElement('div');
    row.className = 'row';
    const txt = document.createElement('div');
    txt.className = 'txt';
    const small = document.createElement('small');
    small.textContent = T.inboxEmpty;
    txt.append(small);
    row.append(txt);
    box.append(row);
    return;
  }

  for (const it of inbox) {
    const row = document.createElement('div');
    row.className = 'row';

    const txt = document.createElement('div');
    txt.className = 'txt';
    const b = document.createElement('b');
    b.textContent = (it.name || '').split('\n')[0] || '…';
    b.dir = 'auto';
    const small = document.createElement('small');
    small.textContent = it.kind === 'file' ? (it.here === false ? T.gone : bytes(it.bytes || 0)) : when(it.at);
    txt.append(b, small);
    row.append(txt);

    if (it.kind === 'file') {
      if (it.here !== false) {
        row.append(act(T.open, () => api.openFile?.(it.path)));
        row.append(act(T.showIn, () => api.revealFile?.(it.path)));
      }
    } else {
      row.append(act(T.copy, (btn) => {
        api.copy?.(it.text || it.name || '');
        said(btn, T.copied);
      }));
      row.append(act(T.toNote, async (btn) => {
        await api.toNote?.(it.text || it.name || '');
        said(btn, T.noted);
      }));
    }
    row.append(act('\u00d7', () => api.forget?.(it.id), 'btn danger'));
    box.append(row);
  }
}

function when(at) {
  const d = new Date(at || Date.now());
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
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
