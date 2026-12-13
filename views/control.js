// Control Center: the switches you reach for without leaving what you are doing.
//
// The two sliders are not here. Volume and brightness already have sliders, their throttles and
// their lock windows in renderer.js; this tab borrows those by id rather than keeping a second
// copy of the state, which would fight the first one every poll.
//
// What is here:
//   * the radios. A tile for a kind the machine has no radio for is never drawn — control-radios
//     omits that key, and a switch that cannot do anything is worse than no switch
//     (nova-sys/radios.rs).
//   * the session actions, behind one chip. Restart, shut down and sign out end the session, and
//     this panel sits one tab from the media controls, so they are not on the surface: the chip
//     opens a menu, and inside it each grave item asks in place and forgets after four seconds.
//     None of them is ever reached except from a click the user just made.
(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const api = window.nova;

  const RADIOS = [
    ['wifi', 'Wi-Fi', '<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0"/><circle cx="12" cy="19.5" r=".9" fill="currentColor"/>'],
    ['bluetooth', 'Bluetooth', '<path d="m7 7 10 10-5 4V3l5 4L7 17"/>'],
  ];
  const POWER = [
    ['lock', 'Lock', '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'],
    ['sleep', 'Sleep', '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>'],
    ['signout', 'Sign out', '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'],
    ['restart', 'Restart', '<path d="M3 12a9 9 0 1 0 2.6-6.4M3 4v5h5"/>'],
    ['shutdown', 'Shut down', '<path d="M12 3v9"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/>'],
  ];
  const GRAVE = new Set(['signout', 'restart', 'shutdown']);
  const svg = (d) => `<svg class="s" viewBox="0 0 24 24">${d}</svg>`;

  let armed = null;
  let armTimer = null;
  function disarm() {
    armed = null;
    clearTimeout(armTimer);
    $$('[data-power]').forEach((b) => { b.classList.remove('arm'); b.querySelector('span').textContent = b.dataset.label; });
  }
  // closing the menu also forgets anything armed inside it
  function closeMenu() {
    $('#ctl-power').hidden = true;
    $('#ctl-pwr-btn').setAttribute('aria-expanded', 'false');
    disarm();
  }

  // ---- radios ----
  function paintRadios(state) {
    $('#ctl-radios').innerHTML = RADIOS
      .filter(([key]) => key in state)
      .map(([key, label, d]) => `
        <button class="ctl-tile" data-radio="${key}" aria-pressed="${state[key] ? 'true' : 'false'}">
          ${svg(d)}<span class="ctl-text">
            <span class="ctl-name">${label}</span>
            <span class="ctl-state">${state[key] ? 'On' : 'Off'}</span>
          </span>
        </button>`)
      .join('');
  }
  async function refresh() {
    try { paintRadios(await api.control.radios()); } catch { paintRadios({}); }
  }

  $('#ctl-radios').addEventListener('click', (e) => {
    const b = e.target.closest('[data-radio]');
    if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    // answer the click at once; the radio manager can take a moment, and refresh has the last word
    b.setAttribute('aria-pressed', String(on));
    b.querySelector('.ctl-state').textContent = on ? 'On' : 'Off';
    api.control.radio(b.dataset.radio, on).then(refresh, refresh);
  });

  // ---- session ----
  $('#ctl-power').innerHTML = POWER.map(([key, label, d]) => `
    <button class="ctl-pw" role="menuitem" data-power="${key}" data-label="${label}">${svg(d)}<span>${label}</span></button>`).join('');

  $('#ctl-pwr-btn').addEventListener('click', () => {
    const open = $('#ctl-power').hidden;
    if (!open) return closeMenu();
    $('#ctl-power').hidden = false;
    $('#ctl-pwr-btn').setAttribute('aria-expanded', 'true');
  });
  // a click anywhere else, or Escape, puts it away
  document.addEventListener('click', (e) => {
    if (!$('#ctl-power').hidden && !e.target.closest('.ctl-pwr')) closeMenu();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

  $('#ctl-power').addEventListener('click', (e) => {
    const b = e.target.closest('[data-power]');
    if (!b) return;
    const key = b.dataset.power;
    if (GRAVE.has(key) && armed !== key) {
      disarm();
      armed = key;
      b.classList.add('arm');
      b.querySelector('span').textContent = 'Sure?';
      armTimer = setTimeout(disarm, 4000);
      return;
    }
    closeMenu();
    api.control.power(key);
  });

  // leaving the tab, or the island closing, forgets a half-made decision
  window.addEventListener('island:mode', (e) => {
    if (e.detail?.mode !== 'expanded') closeMenu();
  });
  document.querySelector('[data-tab="control"]')?.addEventListener('click', () => { refresh(); closeMenu(); });

  refresh();
  setInterval(() => { if (document.getElementById('island').classList.contains('expanded')) refresh(); }, 8000);
})();
