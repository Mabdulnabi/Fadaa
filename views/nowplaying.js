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

  /* A cover for the list, cut down to a thumbnail first.
   *
   * The picture Windows hands over is a megabyte of base64, and eight of those would be eight
   * megabytes written to disk every time a track changes -- for pictures drawn at thirty-two
   * pixels. So each one is redrawn at 64 square and kept as a few kilobytes of JPEG, which is
   * all the list can show anyway.
   *
   * It is squared off from the middle rather than squashed: a video's picture is a wide one,
   * and stretching a face to fit a square is worse than cropping it. */
  const SMALL = 64;
  function shrink(src) {
    return new Promise((done) => {
      if (!src) { done(''); return; }
      const img = new Image();
      img.onload = () => {
        try {
          const side = Math.min(img.naturalWidth, img.naturalHeight);
          if (!side) { done(''); return; }
          const c = document.createElement('canvas');
          c.width = SMALL;
          c.height = SMALL;
          const g = c.getContext('2d');
          g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, SMALL, SMALL);
          done(c.toDataURL('image/jpeg', 0.72));
        } catch { done(''); }
      };
      img.onerror = () => done('');
      img.src = src;
    });
  }

  const artNow = (m) => {
    if (m.thumb) return `data:${m.thumb.startsWith('iVBOR') ? 'image/png' : 'image/jpeg'};base64,${m.thumb}`;
    return window.islandThumb?.() ? `data:image/jpeg;base64,${window.islandThumb()}` : (window.islandArtwork?.() || '');
  };

  function remember(m) {
    const id = idOf(m);
    const row = { id, title: m.title || '', artist: m.artist || '', app: m.app || '', art: '', at: Date.now() };
    shrink(artNow(m)).then((art) => {
      if (!art) return;
      const r = recent.find((x) => x.id === id);
      if (!r || r.art) return;
      r.art = art;
      emit();
      save();
    });
    const was = recent.length;
    recent = [row, ...recent.filter((r) => r.id !== id)].slice(0, KEEP);
    if (was !== recent.length || recent[0].id !== id) emit();
    else emit();
    save();
  }

  /* A track is written down the moment it settles, and its cover usually turns up after that
   * -- Windows publishes the picture a beat late, and a looked-up one takes a search. The row
   * is already in the list by then, so it is filled in when the picture arrives rather than
   * being left with a music note for as long as the list remembers it. */
  function backfill(m) {
    const row = recent.find((r) => r.id === idOf(m));
    if (!row || row.art) return;
    const src = artNow(m);
    if (!src) return;
    shrink(src).then((art) => {
      if (!art || row.art) return;
      row.art = art;
      emit();
      save();
    });
  }

  function onMedia(m) {
    if (!m || !m.has || !m.title) { pending = null; return; }
    backfill(m);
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
