/* Settings › Link, for the فضاء Link plugin.
 *
 * The page is a plugin's page, so it is only there while the plugin is: the tab and the section
 * come and go with it, the same way the island's tab and the window do. A settings page for
 * something that has been removed is a page whose switches do nothing.
 *
 * The device itself is not managed here. This page is the three doors — the clipboard, pictures,
 * files — and one line saying what is linked; pairing needs a code read off two screens, and that
 * belongs in the Link window, which this page's button opens.
 */
(() => {
  const api = window.api || window.prefs || {};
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

  function draw() {
    const paired = state.paired || [];
    const d = paired[0];
    const name = $('#link-device');
    const line = $('#link-state');
    const off = $('#link-unpair');
    if (!name || !line || !off) return;
    if (!d) {
      name.textContent = 'No device linked yet.';
      line.textContent = 'Only on your Wi-Fi, encrypted, no account';
      off.hidden = true;
      return;
    }
    name.textContent = d.name;
    line.textContent = d.live ? "Fadaa links again by itself when it's back on this Wi-Fi." : d.online ? 'Click to connect' : 'Not connected';
    off.hidden = false;
    off.dataset.id = d.id;
  }

  async function plugins() {
    const r = await api.plugins?.();
    const all = Array.isArray(r?.plugins) ? r.plugins : [];
    const me = all.find((p) => p.id === 'fadaa-link');
    showing(!!me && !!me.installed && me.enabled !== false);
  }

  function start() {
    $('#link-pair')?.addEventListener('click', () => api.linkOpen?.());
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
