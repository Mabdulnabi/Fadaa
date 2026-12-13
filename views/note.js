// Mini Note: somewhere to put a thought without opening anything.
//
// A note is whatever you typed — nothing is formatted and nothing is parsed. Notes live in the
// app's own store under the "notes" namespace, so they survive a restart and never touch the
// page's localStorage, which the island clears freely.
//
//   { v: 1, items: [{ id, text, pin, at }] }   // newest first, pinned above the rest
//
// Saving is on a short debounce rather than on blur: the island can close the moment the cursor
// leaves it, and a note you typed and lost is worse than one extra write.
(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.nova;
  const NS = 'notes';
  const KEY = 'mini';
  const MAX_TEXT = 8000;   // a long note; past this is almost certainly a paste gone wrong
  const MAX_NOTES = 200;
  const SAVE_MS = 450;

  let items = [];
  let open = null;         // id of the note in the editor
  let saveTimer = null;
  let loaded = false;

  const now = () => Date.now();
  const title = (t) => (t || '').trim().split('\n', 1)[0].slice(0, 60) || 'Untitled';
  const body = (t) => (t || '').trim().split('\n').slice(1).join(' ').slice(0, 90);

  function when(ms) {
    const d = new Date(ms);
    const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 864e5);
    if (days === 0) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (days === 1) return 'Yesterday';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  // pinned first, then newest; the order the list is drawn in and the order we save in
  const sorted = () => [...items].sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || b.at - a.at);

  async function load() {
    let raw = null;
    try { raw = await api?.store?.get(NS, KEY); } catch {}
    const list = Array.isArray(raw?.items) ? raw.items : [];
    items = list
      .filter((n) => n && typeof n.id === 'string' && typeof n.text === 'string')
      .slice(0, MAX_NOTES)
      .map((n) => ({ id: n.id, text: n.text.slice(0, MAX_TEXT), pin: !!n.pin, at: Number(n.at) || now() }));
    loaded = true;
    if (!items.length) add('');
    else select(sorted()[0].id);
    paint();
  }

  function save() {
    if (!loaded) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      // an empty note that is not the one being edited is not a note
      items = items.filter((n) => n.text.trim() || n.id === open).slice(0, MAX_NOTES);
      api?.store?.set(NS, KEY, { v: 1, items: sorted() })?.catch?.(() => {});
    }, SAVE_MS);
  }

  function add(text) {
    const n = { id: `n${now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text, pin: false, at: now() };
    items.unshift(n);
    open = n.id;
    return n;
  }
  const current = () => items.find((n) => n.id === open) || null;

  function select(id) {
    open = id;
    const n = current();
    $('#nt-text').value = n ? n.text : '';
    paint();
  }

  function paint() {
    const q = $('#nt-find').value.trim().toLowerCase();
    const list = sorted().filter((n) => !q || n.text.toLowerCase().includes(q));
    $('#nt-items').innerHTML = list.length
      ? list.map((n) => `
        <button class="nt-item${n.id === open ? ' on' : ''}${n.pin ? ' pin' : ''}" data-note="${n.id}" role="option" aria-selected="${n.id === open}">
          <span class="nt-t" dir="auto">${esc(title(n.text))}</span>
          <span class="nt-b" dir="auto">${esc(body(n.text)) || '<i>Empty</i>'}</span>
        </button>`).join('')
      : `<p class="nt-none">${q ? 'Nothing matches' : 'No notes yet'}</p>`;
    const n = current();
    $('#nt-when').textContent = n ? when(n.at) : '';
    $('#nt-pin').setAttribute('aria-pressed', String(!!n?.pin));
  }

  const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---- the hooks ----
  $('#nt-text').addEventListener('input', (e) => {
    const n = current() || add('');
    n.text = e.target.value.slice(0, MAX_TEXT);
    n.at = now();
    save();
    paint();
  });
  $('#nt-find').addEventListener('input', paint);
  $('#nt-new').addEventListener('click', () => {
    // a blank note already open is the new note; opening a second one would leave the first behind
    if (current() && !current().text.trim()) return $('#nt-text').focus();
    add('');
    $('#nt-text').value = '';
    paint();
    $('#nt-text').focus();
  });
  $('#nt-items').addEventListener('click', (e) => {
    const b = e.target.closest('[data-note]');
    if (b) select(b.dataset.note);
  });
  $('#nt-pin').addEventListener('click', () => {
    const n = current();
    if (!n) return;
    n.pin = !n.pin;
    save();
    paint();
  });
  $('#nt-del').addEventListener('click', () => {
    if (!current()) return;
    items = items.filter((n) => n.id !== open);
    if (!items.length) add('');
    select(sorted()[0].id);
    save();
  });

  // the island can close mid-word; write what is there before it does
  window.addEventListener('island:mode', (e) => {
    if (e.detail?.mode !== 'expanded') {
      clearTimeout(saveTimer);
      saveTimer = null;
      if (loaded) api?.store?.set(NS, KEY, { v: 1, items: sorted().filter((n) => n.text.trim()) })?.catch?.(() => {});
    }
  });

  load();
})();
