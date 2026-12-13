// Clipboard: everything you copied lately, as a page of its own.
//
// The history itself is not kept here. The app already watches the clipboard and holds the list
// (system-snapshot's `clips`, and the `clipboard` message when it changes); this page reads that
// one list and asks the app to copy an entry back. Keeping a second copy in the page would mean
// two histories that drift, and a page that remembers what the app was told to forget.
//
// The System page shows the last few in a card. This shows all of them, with a search.
(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.nova;
  let clips = [];

  const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const flat = (t) => t.replace(/\s+/g, ' ').trim();

  // what kind of thing it is, so a link does not look like a paragraph
  function kind(t) {
    const s = String(t ?? '').trim();
    if (/^https?:\/\/\S+$/i.test(s)) return ['link', 'Link'];
    if (/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(s)) return ['mail', 'Email'];
    if (/^[-+]?\d[\d\s,.]*$/.test(s) && s.length < 24) return ['num', 'Number'];
    if (s.includes('\n')) return ['text', `${s.split('\n').length} lines`];
    return ['text', `${s.length} chars`];
  }

  function paint() {
    const q = $('#cb-find').value.trim().toLowerCase();
    /* An entry is `{ text, chars, long, pinned }` and has been since the clipboard gained
       pinning; this page was still reading the list as bare strings, so `t.trim()` threw on
       every paint and the page stayed empty. */
    const list = clips.map((c, i) => [String(c?.text ?? c ?? ''), i])
      .filter(([t]) => !q || t.toLowerCase().includes(q));
    if (!list.length) {
      $('#cb-items').innerHTML = `<p class="nt-none">${
        q ? 'Nothing matches' : 'Text you copy shows up here'
      }</p>`;
      return;
    }
    $('#cb-items').innerHTML = list.map(([t, i]) => {
      const [k, note] = kind(t);
      return `<button class="cb-item" data-clip="${i}" data-k="${k}" title="Click to copy">
        <span class="cb-t" dir="auto">${esc(flat(t)).slice(0, 160)}</span>
        <span class="cb-n">${note}</span>
      </button>`;
    }).join('');
  }

  $('#cb-find').addEventListener('input', paint);
  $('#cb-items').addEventListener('click', (e) => {
    const b = e.target.closest('[data-clip]');
    if (!b) return;
    api?.system?.copyClip(Number(b.dataset.clip));
    b.classList.add('copied');
    setTimeout(() => b.classList.remove('copied'), 1200);
  });
  $('#cb-clear').addEventListener('click', () => api?.system?.clearClips());

  api?.onClipboard?.((list) => { clips = Array.isArray(list) ? list : []; paint(); });
  api?.system?.snapshot?.().then((s) => { clips = s?.clips || []; paint(); }).catch(() => paint());
})();
