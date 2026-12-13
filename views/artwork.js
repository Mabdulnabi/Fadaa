// The cover for what is playing, when the machine has none to give.
//
// Windows hands over a thumbnail for a track only when the app bothers to publish one. A
// browser almost never does, so a song played from a web player arrives with a title, an
// artist and a blank square -- and most of what people listen to arrives that way.
//
// So the cover is looked up by name instead: Apple first, Deezer after. Not the video's own
// picture, which is a thumbnail of a video and not of a record; the album's cover, the same
// one the song would have had if it had been played from a music app.
//
// Nothing here reaches the network itself. The page may not: its CSP allows no remote images
// and no remote fetches, which is the point. The bytes come back through the app, from a host
// on a list the page cannot widen, as a data: URL.
(() => {
  const KEEP = 12;      // covers held in memory
  const MISS_MS = 15000; // how long a fruitless search is left alone
  const CALL_MS = 5000;

  const bridge = window.nova || {};
  const hits = new Map();
  const inflight = new Map();
  const misses = new Map();
  let current = { key: '', art: '' };

  const emit = () => window.dispatchEvent(new CustomEvent('island:artwork'));

  const keyOf = (artist, title) => {
    const t = (title || '').trim().toLowerCase();
    if (!t) return '';
    const a = (artist || '').trim().toLowerCase();
    return a ? `${a} - ${t}` : t;
  };

  /* A voice note is not a record. These apps put a contact's name or a post's first words in
   * the title, and searching a music catalogue for that finds some unrelated song and shows
   * its cover with full confidence -- worse than the blank square it replaced. */
  const SOCIAL = ['whatsapp', 'netflix', 'tiktok', 'tik tok', 'instagram', 'threads', 'discord', 'reddit'];
  const isSocial = (m) => {
    const t = (m.title || '').toLowerCase();
    const a = (m.artist || '').toLowerCase();
    const p = (m.app || '').toLowerCase();
    if (SOCIAL.some((s) => t.includes(s) || a.includes(s) || p.includes(s))) return true;
    return a === 'x' || t.endsWith(' / x') || t.endsWith(' | x') || t.includes('on x:') || /(?:^|\s)r\/[a-z0-9_]+/i.test(t);
  };

  const json = async (url) => {
    const r = await Promise.race([
      bridge.store?.text?.(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' } }),
      new Promise((res) => setTimeout(() => res({ error: 'slow' }), CALL_MS)),
    ]);
    if (!r || r.error || !r.text) return null;
    try { return JSON.parse(r.text); } catch { return null; }
  };

  const enc = encodeURIComponent;

  /* Folded so two spellings of one name meet: Arabic marks dropped, the alef and ya and ta
   * marbuta written one way, and everything that is not a letter thrown out. */
  const fold = (x) => (x || '')
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^a-z0-9؀-ۿ]+/g, '');

  /* The catalogues answer a loose query loosely: searching Apple for أم كلثوم دارت الأيام
   * offers back Cairokee's "Kan Lak Ma'aya (feat. Umm Kulthum)" -- a real record, with a real
   * cover, of a different song. Taking the first answer with a picture is how you end up
   * showing that cover over Umm Kulthum with complete confidence.
   *
   * So the record has to name the song. The artist alone cannot vouch for it: the same search
   * also offers "Umm Kulthum - Lesa Faker", which is the right singer and the wrong record.
   * A cover that cannot be tied to the title is not shown at all -- the empty square was at
   * least honest. */
  const names = (candidate, title) => {
    const c = fold(candidate);
    const t = fold(title);
    return !!c && !!t && (t.includes(c) || c.includes(t));
  };

  // Apple's search answers with a 100px cover; the same URL serves 600 if you ask it to.
  async function search(term, title) {
    const it = await json(`https://itunes.apple.com/search?term=${enc(term)}&entity=song&limit=3`);
    for (const r of it?.results || []) {
      if (r?.artworkUrl100 && names(r.trackName, title)) {
        return r.artworkUrl100.replace('100x100bb', '600x600bb');
      }
    }
    const dz = await json(`https://api.deezer.com/search?q=${enc(term)}&limit=3`);
    for (const d of dz?.data || []) {
      const c = d?.album?.cover_xl || d?.album?.cover_big || d?.album?.cover_medium;
      if (c && names(d.title, title)) return c;
    }
    return null;
  }

  async function look(artist, title) {
    const key = keyOf(artist, title);
    if (!key) return null;
    if (hits.has(key)) return hits.get(key);
    if (inflight.has(key)) return inflight.get(key);
    const missed = misses.get(key);
    if (missed && Date.now() - missed < MISS_MS) return null;

    const job = (async () => {
      try {
        // the same cleaning the libraries are searched with, so the cover belongs to the same
        // song as the words
        const n = window.islandTrackName ? window.islandTrackName(artist, title) : { artist, title };
        const term = `${n.artist ? `${n.artist} ` : ''}${n.title}`.trim();
        if (!term) return null;
        let url = await search(term, n.title);
        // the artist may be a channel that is in no catalogue; the song's own name is not
        if (!url && n.artist && n.title.length >= 2) url = await search(n.title, n.title);
        if (!url) { misses.set(key, Date.now()); return null; }
        const r = await bridge.store?.image?.(url);
        if (!r || r.error || !r.data) { misses.set(key, Date.now()); return null; }
        misses.delete(key);
        if (hits.size >= KEEP) hits.delete(hits.keys().next().value);
        hits.set(key, r.data);
        return r.data;
      } catch {
        misses.set(key, Date.now());
        return null;
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, job);
    return job;
  }

  function onMedia(m) {
    if (!m || !m.has || !m.title || isSocial(m)) {
      if (current.key) { current = { key: '', art: '' }; emit(); }
      return;
    }
    const key = keyOf(m.artist, m.title);
    if (key === current.key) return;
    current = { key, art: hits.get(key) || '' };
    emit();
    look(m.artist, m.title).then((art) => {
      if (!art || keyOf(m.artist, m.title) !== current.key) return;
      current = { key: current.key, art };
      emit();
      // the classic island paints a placeholder until a real one turns up; this is one
      window.islandSetArt?.(art);
    });
  }

  window.islandArtwork = () => current.art;

  if (bridge.onMedia) bridge.onMedia(onMedia);
  else window.addEventListener('island:media', (e) => onMedia(e.detail));
})();
