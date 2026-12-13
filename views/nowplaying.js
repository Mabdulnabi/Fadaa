// What has been playing lately, and which app is playing it.
//
// The media feed says what is playing *now* and nothing about what came before, so the list on
// the Now Playing tab has to be remembered by somebody. It is remembered here rather than in the
// React page for the usual reason: the page is unmounted every time the island collapses, and a
// history that forgets itself whenever you look away is not a history.
//
// A track is only written down once it has actually been playing for a moment. Skipping through
// a playlist otherwise fills the list with tracks that were never heard.
(() => {
  const KEEP = 8;
  const SETTLE_MS = 5000;

  const bridge = window.nova || {};
  let recent = [];
  let pending = null;
  let since = 0;

  const emit = () => window.dispatchEvent(new CustomEvent('island:recent'));

  Promise.resolve(bridge.store?.get?.('media', 'recent')).then((v) => {
    if (Array.isArray(v)) { recent = v.slice(0, KEEP); emit(); }
  }).catch(() => {});

  const save = () => bridge.store?.set?.('media', 'recent', recent);

  const idOf = (m) => `${m.title || ''}\u0000${m.artist || ''}\u0000${m.app || ''}`;

  function remember(m) {
    const id = idOf(m);
    const row = { id, title: m.title || '', artist: m.artist || '', app: m.app || '', at: Date.now() };
    const was = recent.length;
    recent = [row, ...recent.filter((r) => r.id !== id)].slice(0, KEEP);
    if (was !== recent.length || recent[0].id !== id) emit();
    else emit();
    save();
  }

  function onMedia(m) {
    if (!m || !m.has || !m.title) { pending = null; return; }
    const id = idOf(m);
    if (pending !== id) { pending = id; since = Date.now(); return; }
    if (!since || Date.now() - since < SETTLE_MS) return;
    since = 0;
    if (recent[0]?.id !== id) remember(m);
  }

  if (bridge.onMedia) bridge.onMedia(onMedia);

  window.islandRecent = () => recent.slice();

  window.islandRecentClear = () => { recent = []; save(); emit(); };
})();
