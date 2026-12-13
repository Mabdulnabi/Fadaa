// Notifications: what other apps said while فضاء was running.
//
// The service that reads Windows' notification center keeps nothing and writes nothing
// (services/appnotify.rs says so in its first line). This page does not change that: the list
// lives in this page's memory for as long as the app is open, and goes when it closes. Nothing
// is saved to disk, so a page you can look at costs you no record you did not have.
//
// Turning the feature off in Settings clears what is here too — a switch that leaves the old
// ones on screen has not really been turned off.
(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.nova;
  const MAX = 60;
  let items = [];

  const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function when(ms) {
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 60) return 'now';
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  // the app's own colour when the service could read it, a steady grey when it could not
  function mark(n) {
    const rgb = Array.isArray(n.rgb) && n.rgb.length === 3 ? n.rgb.join(',') : null;
    const tint = rgb ? ` style="background: rgba(${rgb}, .9)"` : '';
    const letter = esc((n.app || '?').trim()[0] || '?').toUpperCase();
    return n.icon
      ? `<img class="nf-ico" src="${esc(n.icon)}" alt="">`
      : `<span class="nf-ico nf-letter"${tint}>${letter}</span>`;
  }

  function paint() {
    if (!items.length) {
      $('#nf-items').innerHTML = `<p class="nt-none">Notifications from other apps land here while فضاء is open. None are saved.</p>`;
      return;
    }
    $('#nf-items').innerHTML = items.map((n) => `
      <button class="nf-item" data-nid="${n.id}" title="Open ${esc(n.app)}">
        ${mark(n)}
        <span class="nf-text">
          <span class="nf-top"><b dir="auto">${esc(n.title) || esc(n.app)}</b><i>${when(n.at)}</i></span>
          <span class="nf-body" dir="auto">${esc(n.body)}</span>
        </span>
      </button>`).join('');
  }

  api?.onAppNotify?.((n) => {
    if (!n || typeof n.id !== 'number') return;
    items = [{ ...n, at: Date.now() }, ...items.filter((o) => o.id !== n.id)].slice(0, MAX);
    paint();
  });

  $('#nf-items').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nid]');
    if (b) api?.appNotifyOpen?.(Number(b.dataset.nid));
  });

  window.addEventListener('island:features', (e) => {
    if (e.detail && e.detail.appNotify === false && items.length) { items = []; paint(); }
  });

  paint();
})();
