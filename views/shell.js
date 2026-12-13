// Two shells for the same pages.
//
//   classic  — the shape this app has always had: a chip, a pill of tab names, and the clock.
//   horizon  — a quiet status line, the page's own title in the middle, and the pager as a strip
//              along the foot. It gives the title the width the pill used to take.
//
// The bell, the gear, the weather chip, the clock and the pager are MOVED between the two, never
// copied: every one of them exists exactly once in the document, so no id is ever duplicated and
// renderer.js keeps writing to the element the user is actually looking at.
//
// renderer.js still owns which page is active and the order the buttons sit in. This file only
// reads that and reflects it, so there is one source of truth for the current page.
(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.nova;
  const LAYOUTS = new Set(['classic', 'horizon']);

  const top = $('.topbar');
  const sh = $('.sh');
  const pager = () => $('.seg');
  if (!top || !sh) return;

  function apply(mode) {
    if (!LAYOUTS.has(mode)) mode = 'horizon';
    if (document.body.dataset.layout === mode) return;
    document.body.dataset.layout = mode;

    const bell = $('#open-news'), gear = $('#open-settings');
    const wx = $('#wx-mini'), when = $('.clock-time'), nav = pager();

    if (mode === 'horizon') {
      $('#sh-bell').append(bell);
      $('#sh-gear').append(gear);
      $('#sh-wx').append(wx);
      $('#sh-when').append(when);
      $('#pg-dock').append(nav);
      nav.classList.add('pg');
    } else {
      nav.classList.remove('pg');
      // back exactly as the markup had it: chip, pill, then bell · gear · weather · clock
      const clock = $('.clock');
      clock.append(bell, gear, wx, when);
      top.insertBefore(nav, clock);
    }
    sh.hidden = mode !== 'horizon';
    top.hidden = mode === 'horizon';
    paint();
  }

  // ---- the page's name, for the layout that shows one ----
  const name = $('#pg-name');
  const tabs = () => [...pager().querySelectorAll('.tab')].filter((t) => !t.hidden);
  function paint() {
    const on = pager()?.querySelector('.tab.active');
    if (name) name.textContent = on ? (on.getAttribute('aria-label') || '') : '';
  }

  // a hidden tab is not a page the user has, so the arrows step over it
  function step(by) {
    const list = tabs();
    if (list.length < 2) return;
    const at = list.indexOf(pager().querySelector('.tab.active'));
    list[(((at < 0 ? 0 : at) + by) % list.length + list.length) % list.length].click();
  }
  $('#pg-prev')?.addEventListener('click', () => step(-1));
  $('#pg-next')?.addEventListener('click', () => step(1));

  // renderer.js moves the active class; watching for it beats guessing when it happens
  new MutationObserver(paint).observe(document.getElementById('island') || document.body, {
    subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-label'],
  });

  // ---- which layout ----
  apply('horizon');
  api?.features?.().then((f) => apply(f?.layout)).catch(() => {});
  window.addEventListener('island:features', (e) => apply(e.detail?.layout));
})();
