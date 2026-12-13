// Volume Mixer: one slider an app, the way Windows' own mixer works.
//
// The list is polled rather than pushed: Windows has no event for "an app started playing", and
// the session list is cheap to walk. It is only polled while this page is the one on screen —
// a mixer nobody is looking at has nothing to say.
//
// A drag is answered straight away and the poll is held off until the finger is up, so the
// slider never jumps back to a value read a moment before the user moved it.
(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.nova;
  const POLL_MS = 1200;
  const HOLD_MS = 900;   // after a drag, ignore what the poll says for this long

  let rows = [];
  let held = new Map();  // pid -> until when the page's own value wins
  let timer = null;
  let dragging = null;

  const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pct = (v) => Math.round(Math.max(0, Math.min(1, v)) * 100);

  function paint() {
    if (!rows.length) {
      $('#mx-items').innerHTML = `<p class="nt-none">No app is playing sound right now</p>`;
      return;
    }
    const open = document.activeElement?.closest?.('[data-pid]')?.dataset?.pid;
    $('#mx-items').innerHTML = rows.map((r) => `
      <div class="mx-row" data-pid="${r.pid}" data-muted="${r.muted}">
        <button class="mx-mute" aria-pressed="${r.muted}" aria-label="${r.muted ? 'Unmute' : 'Mute'} ${esc(r.name)}">
          <svg class="s" viewBox="0 0 24 24">${r.muted
            ? '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m16 9 5 6M21 9l-5 6"/>'
            : '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>'}</svg>
        </button>
        <span class="mx-name" dir="auto" title="${esc(r.name)}">${esc(r.name)}</span>
        <span class="mx-track"><b class="mx-fill"><i class="mx-peak"></i></b></span>
        <b class="mx-val">${pct(r.vol)}%</b>
      </div>`).join('');
    rows.forEach(draw);
    if (open) $(`[data-pid="${open}"] .mx-mute`)?.focus();
  }

  // levels are drawn from JS rather than re-rendered, so a drag never rebuilds the row under it
  function draw(r) {
    const el = $(`.mx-row[data-pid="${r.pid}"]`);
    if (!el) return;
    el.querySelector('.mx-fill').style.width = `${pct(r.vol)}%`;
    el.querySelector('.mx-peak').style.transform = `scaleX(${Math.max(0, Math.min(1, r.peak || 0))})`;
    el.querySelector('.mx-val').textContent = `${pct(r.vol)}%`;
    el.dataset.muted = String(r.muted);
  }

  async function refresh() {
    if (dragging) return;
    let list = [];
    try { list = await api?.mixer?.list(); } catch {}
    if (!Array.isArray(list)) list = [];
    const now = Date.now();
    const next = list.map((r) => {
      const mine = held.get(r.pid);
      return mine && mine.until > now ? { ...r, vol: mine.vol, muted: mine.muted } : r;
    });
    const same = next.length === rows.length && next.every((r, i) => rows[i].pid === r.pid && rows[i].name === r.name);
    rows = next;
    if (same) rows.forEach(draw);
    else paint();
  }

  // ---- the drag ----
  function levelAt(track, clientX) {
    const b = track.getBoundingClientRect();
    const x = getComputedStyle(track).direction === 'rtl' ? b.right - clientX : clientX - b.left;
    return Math.max(0, Math.min(1, x / Math.max(1, b.width)));
  }
  function apply(pid, vol) {
    const r = rows.find((x) => x.pid === pid);
    if (!r) return;
    r.vol = vol;
    if (vol > 0 && r.muted) r.muted = false;   // moving a muted slider is asking to hear it
    held.set(pid, { vol, muted: r.muted, until: Date.now() + HOLD_MS });
    draw(r);
    api?.mixer?.set(pid, vol)?.catch?.(() => {});
    if (vol > 0) api?.mixer?.mute(pid, false)?.catch?.(() => {});
  }

  $('#mx-items').addEventListener('pointerdown', (e) => {
    const track = e.target.closest('.mx-track');
    if (!track) return;
    const pid = Number(track.closest('[data-pid]').dataset.pid);
    dragging = pid;
    track.setPointerCapture?.(e.pointerId);
    apply(pid, levelAt(track, e.clientX));
    const move = (ev) => apply(pid, levelAt(track, ev.clientX));
    const up = () => {
      dragging = null;
      track.removeEventListener('pointermove', move);
      track.removeEventListener('pointerup', up);
      track.removeEventListener('pointercancel', up);
    };
    track.addEventListener('pointermove', move);
    track.addEventListener('pointerup', up);
    track.addEventListener('pointercancel', up);
  });

  $('#mx-items').addEventListener('click', (e) => {
    const b = e.target.closest('.mx-mute');
    if (!b) return;
    const pid = Number(b.closest('[data-pid]').dataset.pid);
    const r = rows.find((x) => x.pid === pid);
    if (!r) return;
    r.muted = !r.muted;
    held.set(pid, { vol: r.vol, muted: r.muted, until: Date.now() + HOLD_MS });
    paint();
    api?.mixer?.mute(pid, r.muted)?.catch?.(() => {});
  });

  // ---- only while this page is the one on screen ----
  function watch(on) {
    clearInterval(timer);
    timer = null;
    if (!on) return;
    refresh();
    timer = setInterval(refresh, POLL_MS);
  }
  const showing = () => document.getElementById('island')?.classList.contains('expanded')
    && !document.getElementById('v-mixer')?.classList.contains('none')
    && document.querySelector('.tab[data-tab="mixer"]')?.classList.contains('active');

  new MutationObserver(() => watch(showing())).observe(document.getElementById('island') || document.body, {
    subtree: true, attributes: true, attributeFilter: ['class'],
  });
  paint();
})();
