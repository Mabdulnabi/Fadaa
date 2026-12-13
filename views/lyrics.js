// Lyrics for what is playing: six providers, an automatic order over them, and a cache.
//
// This owns lyrics the way views/prayer.js owns prayer times — one place that fetches, decodes
// and remembers, with the pages reading it through window.islandLyrics() and the island:lyrics
// event. The island panel and the mini player both show the same words that way, and a track
// change costs one lookup rather than one per window.
//
// Everything reaches the network through nova.store.text (nova-app store.rs), never fetch().
// Two reasons, and the second is the one that matters: the page's CSP is default-src 'self', and
// every one of these providers needs a browser User-Agent while NetEase and QQ Music answer
// nothing without a Referer — both forbidden header names in fetch(), so a page physically
// cannot make these requests itself.
(() => {
  const PROVIDERS = [
    { id: 'auto', name: 'Auto Fallback', badge: 'Auto' },
    { id: 'betterlyrics', name: 'Better Lyrics', badge: 'Better' },
    { id: 'kugou', name: 'KuGou', badge: 'KuGou' },
    { id: 'netease', name: 'NetEase', badge: 'NetEase' },
    { id: 'lrclib', name: 'LRCLIB', badge: 'LRCLIB' },
    { id: 'qqmusic', name: 'QQ Music', badge: 'QQ Music' },
    { id: 'genius', name: 'Genius', badge: 'Genius' },
  ];

  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  const CALL_MS = 20_000; // one provider's own budget, the same as the fetch behind it
  // 20s, not the 8s that would do on a fast link: opening the connection to the China-hosted
  // providers costs 5-6s on its own here, and KuGou spends four calls in a row before it has
  // anything to say. This is only the worst case -- auto stops at the first good answer, so a
  // longer budget costs nothing when one of them is quick.
  const FAST_MS = 900;    // how long a good answer waits for a better one
  const MISS_MS = 5 * 60 * 1000; // a miss is forgotten this soon: the words may appear later

  /* ---------- text ---------- */

  // "Song (Official Video) [Remastered] - Topic" -> "Song". The providers match on the plain name,
  // and a title carrying its upload furniture matches nothing anywhere.
  const JUNK = /\s*[([](?:official|lyric|lyrics|audio|video|mv|m\/v|visuali[sz]er|performance|hd|hq|4k|remaster(?:ed)?|explicit|clean|radio edit|full album|color coded)[^)\]]*[)\]]/gi;

  function cleanTitle(s) {
    if (!s) return '';
    // A YouTube title is written to be clicked, not matched: emoji, hashtags and furniture are
    // all in there. "\u0623\u0645 \u0643\u0644\u062b\u0648\u0645 \ud83c\udf39 \u062f\u0627\u0631\u062a \u0627\u0644\u0623\u064a\u0627\u0645 \ud83c\udfbc #hum" has to become
    // "\u0623\u0645 \u0643\u0644\u062b\u0648\u0645 \u062f\u0627\u0631\u062a \u0627\u0644\u0623\u064a\u0627\u0645" before any library will recognise it.
    let t = String(s).replace(JUNK, '');
    t = t.replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F]/gu, ' ');
    t = t.replace(/#/g, ' '); // keep the word: "#Umm Kulthum" is the artist, in Latin
    t = t.replace(/\s*[-–—]\s*topic\s*$/i, '');
    t = t.replace(/\s*\|.*$/, '');
    t = t.replace(/\s*(?:feat\.?|ft\.?|featuring)\s+[^([]*$/i, '');
    return t.replace(/\s+/g, ' ').trim();
  }

  function cleanArtist(s) {
    if (!s) return '';
    let a = String(s).replace(/\s*[-–—]\s*topic\s*$/i, '');
    a = a.split(/\s*(?:,|&|feat\.?|ft\.?|featuring|\bx\b)\s*/i)[0] || a;
    return a.replace(/\s+/g, ' ').trim();
  }

  const fold = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  const near = (a, b) => {
    const x = fold(a);
    const y = fold(b);
    return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
  };

  /* Picks the entry that is most likely the same recording: the title has to look right, and then
   * the closest duration wins. Duration is the tiebreaker rather than the filter because a lot of
   * these catalogues are a few seconds off, and a live cut of the right song still beats the wrong
   * song exactly the right length. */
  function pick(list, title, durSec, nameOf, durOf) {
    let best = null;
    let bestScore = -Infinity;
    for (const it of list) {
      const name = nameOf(it);
      if (!name) continue;
      let score = 0;
      if (near(name, title)) score += 100;
      else if (fold(name).split(' ').some((w) => w && fold(title).includes(w))) score += 20;
      else continue;
      const d = durOf(it);
      if (durSec > 0 && d > 0) score -= Math.min(60, Math.abs(d - durSec));
      if (score > bestScore) { bestScore = score; best = it; }
    }
    return best;
  }

  /* A browser hands Windows the video's title and the channel's name, so a song usually
   * arrives as one string -- "Queen - Bohemian Rhapsody" -- with no artist at all, and every
   * provider searching for a track by that name finds nothing. Splitting it is the difference
   * between lyrics working on YouTube and not working at all.
   *
   * When there is already an artist, the split is only used to drop it from the title; the
   * artist the player gave is better than one guessed from punctuation. */
  function normalize(rawArtist, rawTitle) {
    let artist = cleanArtist(rawArtist);
    let title = cleanTitle(rawTitle) || rawTitle || '';
    if (title.includes(' - ')) {
      const bits = title.split(' - ');
      if (bits.length >= 2) {
        const left = bits[0].trim();
        const right = bits.slice(1).join(' - ').trim();
        if (!artist) {
          artist = left;
          title = cleanTitle(right) || right;
        } else if (artist.toLowerCase() === left.toLowerCase()) {
          title = cleanTitle(right) || right;
        } else if (artist.toLowerCase() === right.toLowerCase()) {
          title = cleanTitle(left) || left;
        }
      }
    }
    return { artist, title };
  }

  /* ---------- formats ---------- */

  const ok = (lines) => Array.isArray(lines) && lines.length > 0;

  // [mm:ss.xx] one line, with the several timestamps a line may carry
  function parseLrc(text) {
    const out = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const stamps = [...raw.matchAll(/\[(\d+):(\d+)(?:[.:](\d+))?\]/g)];
      if (!stamps.length) continue;
      const body = raw.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
      if (!body) continue;
      for (const m of stamps) {
        const frac = m[3] ? Number(`0.${m[3]}`) : 0;
        out.push({ time: Number(m[1]) * 60 + Number(m[2]) + frac, text: body });
      }
    }
    return out.sort((a, b) => a.time - b.time);
  }

  // NetEase YRC and KuGou KRC share a shape: [startMs,durMs] then <offset,dur,0>word per word.
  function parseWordLines(text, base = 0) {
    const out = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const head = raw.match(/^\[(\d+),(\d+)\](.*)$/);
      if (!head) continue;
      const start = Number(head[1]);
      const rest = head[3] || '';
      let body = '';
      // KRC writes a word as <start,dur,0>word and YRC as (start,dur,0)word
    for (const w of rest.matchAll(/[<(](\d+),(\d+),\d+[>)]([^<(]*)/g)) body += w[3];
      if (!body.trim()) {
        const plain = rest.replace(/<[^>]*>|\(\d+,\d+,\d+\)/g, '').trim();
        if (!plain) continue;
        body = plain;
      }
      out.push({ time: (base + start) / 1000, text: body.replace(/\s+/g, ' ').trim() });
    }
    return out.sort((a, b) => a.time - b.time);
  }

  // Apple Music TTML, which is what Better Lyrics hands back
  function parseTtml(xml) {
    const out = [];
    let doc = null;
    try { doc = new DOMParser().parseFromString(xml, 'text/xml'); } catch { return out; }
    if (!doc || doc.querySelector('parsererror')) return out;
    const secs = (v) => {
      if (!v) return null;
      const m = String(v).match(/^(?:(\d+):)?(?:(\d+):)?(\d+(?:\.\d+)?)s?$/);
      if (!m) return null;
      return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3]);
    };
    for (const p of doc.querySelectorAll('p')) {
      const t = secs(p.getAttribute('begin'));
      const body = (p.textContent || '').replace(/\s+/g, ' ').trim();
      if (t == null || !body) continue;
      out.push({ time: t, text: body });
    }
    return out.sort((a, b) => a.time - b.time);
  }

  const KRC_KEY = new Uint8Array([64, 71, 97, 119, 94, 50, 116, 71, 81, 54, 49, 45, 206, 210, 110, 105]);

  /* KRC is base64 of "krc1" + a zlib stream XORed with a fixed key. Decoding it is the only way to
   * read KuGou's good lyrics; the plain LRC it also serves is the fallback below when this fails. */
  async function decodeKrc(b64) {
    let bin;
    try { bin = atob(String(b64).trim()); } catch { return ''; }
    if (bin.length <= 4) return '';
    const body = new Uint8Array(bin.length - 4);
    for (let i = 4; i < bin.length; i++) body[i - 4] = bin.charCodeAt(i) ^ KRC_KEY[(i - 4) % 16];
    try {
      const ds = new DecompressionStream('deflate');
      const buf = await new Response(new Blob([body]).stream().pipeThrough(ds)).arrayBuffer();
      return new TextDecoder('utf-8').decode(buf).replace(/^﻿/, '');
    } catch {
      return '';
    }
  }

  /* ---------- the wire ---------- */

  async function text(url, headers) {
    const r = await window.nova?.store?.text?.(url, { headers: headers || {} });
    if (!r || r.error) throw new Error(r?.error || 'no-bridge');
    return r.text;
  }

  async function json(url, headers) {
    try { return JSON.parse(await text(url, headers)); } catch { return null; }
  }

  const enc = encodeURIComponent;

  /* ---------- providers ---------- */
  /* Each answers { synced, lines, plainLyrics, provider, providerName } or null. A provider that
   * throws is a failure (worth retrying later); one that answers null is a miss. */

  const P = {};

  P.betterlyrics = {
    id: 'betterlyrics',
    name: 'Better Lyrics',
    async get(artist, title, durSec) {
      const q = new URLSearchParams({ s: title, a: artist });
      if (durSec > 0) q.set('d', String(Math.round(durSec)));
      for (const base of ['https://lyrics-api.boidu.dev/getLyrics', 'https://api.betterlyrics.org/getLyrics']) {
        const d = await json(`${base}?${q}`, { 'User-Agent': 'Mozilla/5.0' });
        const lines = parseTtml(d?.ttml || '');
        if (ok(lines)) {
          return { synced: true, lines, plainLyrics: lines.map((l) => l.text).join('\n'), provider: 'betterlyrics', providerName: 'Better Lyrics' };
        }
      }
      return null;
    },
  };

  P.kugou = {
    id: 'kugou',
    name: 'KuGou',
    async get(artist, title, durSec) {
      const h = { 'User-Agent': 'Mozilla/5.0' };
      const q = `${title} ${artist}`.trim();
      const songs = (await json(`http://mobilecdn.kugou.com/api/v3/search/song?format=json&keyword=${enc(q)}&page=1&pagesize=5`, h))?.data?.info;
      if (!Array.isArray(songs) || !songs.length) return null;
      const hash = pick(songs, title, durSec, (s) => s.songname, (s) => Number(s.duration) || 0)?.hash;
      if (!hash) return null;
      const cand = (await json(`http://krcs.kugou.com/search?ver=1&man=yes&client=mobi&keyword=&duration=${durSec > 0 ? Math.round(durSec * 1000) : ''}&hash=${hash}&album_audio_id=`, h))?.candidates;
      if (!Array.isArray(cand) || !cand.length) return null;
      const { id, accesskey } = cand[0] || {};
      if (!id || !accesskey) return null;

      const krc = (await json(`http://lyrics.kugou.com/download?ver=1&client=pc&id=${id}&accesskey=${accesskey}&fmt=krc&charset=utf8`, h))?.content;
      if (typeof krc === 'string' && krc) {
        const lines = parseWordLines(await decodeKrc(krc));
        if (ok(lines)) return { synced: true, lines, plainLyrics: lines.map((l) => l.text).join('\n'), provider: 'kugou', providerName: 'KuGou' };
      }
      const lrc = (await json(`http://lyrics.kugou.com/download?ver=1&client=pc&id=${id}&accesskey=${accesskey}&fmt=lrc&charset=utf8`, h))?.content;
      if (!lrc) return null;
      let plain = '';
      try { plain = new TextDecoder('utf-8').decode(Uint8Array.from(atob(lrc), (c) => c.charCodeAt(0))).replace(/^﻿/, ''); } catch { return null; }
      const lines = parseLrc(plain);
      return ok(lines) ? { synced: true, lines, plainLyrics: plain, provider: 'kugou', providerName: 'KuGou' } : null;
    },
  };

  P.netease = {
    id: 'netease',
    name: 'NetEase',
    async get(artist, title, durSec) {
      const h = { 'User-Agent': UA, Referer: 'https://music.163.com/' };
      const q = `${title} ${artist}`.trim();
      const songs = (await json(`https://music.163.com/api/cloudsearch/pc?s=${enc(q)}&type=1&offset=0&limit=5`, h))?.result?.songs;
      if (!Array.isArray(songs) || !songs.length) return null;
      const id = pick(songs, title, durSec, (s) => s.name, (s) => (Number(s.dt ?? s.duration) || 0) / 1000)?.id;
      if (!id) return null;
      const d = await json(`https://music.163.com/api/song/lyric?id=${id}&lv=-1&tv=-1&yv=-1`, h);
      const yrc = d?.yrc?.lyric;
      if (typeof yrc === 'string' && yrc.trim()) {
        const lines = parseWordLines(yrc);
        if (ok(lines)) return { synced: true, lines, plainLyrics: lines.map((l) => l.text).join('\n'), provider: 'netease', providerName: 'NetEase' };
      }
      const lrc = d?.lrc?.lyric;
      if (typeof lrc !== 'string' || !lrc) return null;
      const lines = parseLrc(lrc);
      return ok(lines) ? { synced: true, lines, plainLyrics: lrc, provider: 'netease', providerName: 'NetEase' } : null;
    },
  };

  P.lrclib = {
    id: 'lrclib',
    name: 'LRCLIB',
    async get(artist, title, durSec) {
      const h = { 'User-Agent': 'Fadaa (https://github.com/Mabdulnabi/Fadaa)' };
      const take = (d) => {
        if (!d) return null;
        if (d.instrumental) return { synced: false, lines: [], plainLyrics: '', instrumental: true, provider: 'lrclib', providerName: 'LRCLIB' };
        const lines = parseLrc(d.syncedLyrics || '');
        if (ok(lines)) return { synced: true, lines, plainLyrics: d.plainLyrics || lines.map((l) => l.text).join('\n'), provider: 'lrclib', providerName: 'LRCLIB' };
        if (d.plainLyrics) return { synced: false, lines: [], plainLyrics: d.plainLyrics, provider: 'lrclib', providerName: 'LRCLIB' };
        return null;
      };
      const one = await json(`https://lrclib.net/api/get?track_name=${enc(title)}&artist_name=${enc(artist)}`, h);
      const hit = take(one);
      if (hit) return hit;
      const many = await json(`https://lrclib.net/api/search?track_name=${enc(title)}&artist_name=${enc(artist)}`, h);
      if (Array.isArray(many)) {
        for (const c of many.slice(0, 5)) {
          const r = take(c);
          if (r) return r;
        }
      }

      /* Field by field is exact, and exactness is the problem for anything not written in
       * English: the catalogue romanises the track but leaves the artist alone, so "تملي معاك"
       * by "عمرو دياب" is filed as "Tamally maak" and a track_name search never sees it. A plain
       * query does find it.
       *
       * Nothing in that answer proves it is the right song, though, so it is only accepted on
       * the duration -- within eight seconds of what is playing -- or on a name that still
       * looks like the one we asked for. Without one of the two this would hand back the
       * confident wrong lyric, which is worse than none. */
      const sift = async (query, needDuration) => {
        const list = await json(`https://lrclib.net/api/search?q=${enc(query)}`, h);
        if (!Array.isArray(list)) return null;
        for (const c of list.slice(0, 8)) {
          const d = Number(c.duration) || 0;
          const fits = durSec > 0 && d > 0
            ? Math.abs(d - durSec) <= 8
            : !needDuration && near(c.trackName || c.name, title);
          if (!fits) continue;
          const r = take(c);
          if (r) return r;
        }
        return null;
      };

      const loose = await sift(`${artist} ${title}`.trim(), false);
      if (loose) return loose;

      /* The query above is an AND over its words, and a YouTube "artist" is the channel --
       * "Nature of Switzerland" is in no catalogue, so every word of it only narrows the search
       * to nothing. Dropping it is the first thing to try.
       *
       * Then the title's own leading words, one at a time. An upload is titled artist-first
       * ("أم كلثوم دارت الأيام"), and the catalogue files the song under its name alone, often
       * romanised -- "We Daret El Ayam". Searching the whole title finds a 2-minute cover;
       * searching "دارت الأيام" finds the 40-minute recording that is actually playing.
       *
       * Each step gives up a word of evidence, so from here a hit is only taken when its
       * length matches what is playing. That is what stops a shorter query handing back a
       * different song with a similar name. */
      const words = title.split(/\s+/).filter(Boolean);
      const alone = await sift(title, false);
      if (alone) return alone;
      if (durSec > 0) {
        for (let i = 1; i <= 3 && i < words.length - 1; i++) {
          const r = await sift(words.slice(i).join(' '), true);
          if (r) return r;
        }
      }
      return null;
    },
  };

  P.qqmusic = {
    id: 'qqmusic',
    name: 'QQ Music',
    async get(artist, title, durSec) {
      const h = { 'User-Agent': UA, Referer: 'https://y.qq.com/' };
      const q = `${title} ${artist}`.trim();
      const list = (await json(`https://c.y.qq.com/soso/fcgi-bin/client_search_cp?p=1&n=5&w=${enc(q)}&format=json`, h))?.data?.song?.list;
      if (!Array.isArray(list) || !list.length) return null;
      const mid = pick(list, title, durSec, (s) => s.songname || s.title, (s) => Number(s.interval) || 0)?.songmid;
      if (!mid) return null;
      const raw = await text(`https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${enc(mid)}&format=json&nobase64=0&g_tk=5381`, h);
      let d = null;
      try { d = JSON.parse(raw.replace(/^[^{]*\(/, '').replace(/\)[^)]*$/, '')); } catch { return null; }
      if (!d?.lyric) return null;
      let plain = '';
      try { plain = new TextDecoder('utf-8').decode(Uint8Array.from(atob(d.lyric), (c) => c.charCodeAt(0))).replace(/^﻿/, ''); } catch { return null; }
      const lines = parseLrc(plain);
      return ok(lines) ? { synced: true, lines, plainLyrics: plain, provider: 'qqmusic', providerName: 'QQ Music' } : null;
    },
  };

  P.genius = {
    id: 'genius',
    name: 'Genius',
    async get(artist, title) {
      const h = { 'User-Agent': UA };
      const q = `${artist ? `${artist} ` : ''}${title}`.trim();
      const sections = (await json(`https://genius.com/api/search/multi?q=${enc(q)}`, h))?.response?.sections;
      if (!Array.isArray(sections)) return null;
      const hits = (sections.find((s) => s.type === 'song') || sections[0])?.hits;
      if (!Array.isArray(hits) || !hits.length) return null;
      const path = hits.find((x) => near(x?.result?.title, title))?.result?.path;
      if (!path) return null;
      const html = await text(`https://genius.com${path}`, h);
      // read as a document, never inserted into one: this is somebody else's page
      let plain = '';
      try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        for (const el of doc.querySelectorAll('[data-lyrics-container="true"]')) {
          el.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
          plain += `${el.textContent || ''}\n`;
        }
      } catch { return null; }
      plain = plain.replace(/\n{3,}/g, '\n\n').trim();
      // Genius is words only, never timings
      return plain ? { synced: false, lines: [], plainLyrics: plain, provider: 'genius', providerName: 'Genius' } : null;
    },
  };

  /* ---------- the automatic order ---------- */

  const wordish = (r) => !!r && r.synced && ok(r.lines) && r.lines.length > 4;

  async function call(p, artist, title, durSec) {
    try {
      const r = await Promise.race([
        p.get(artist, title, durSec),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), CALL_MS)),
      ]);
      return { id: p.id, result: r || null, failed: false };
    } catch {
      return { id: p.id, result: null, failed: true };
    }
  }

  /* Asks every library at once and takes the first answer worth stopping for.
   *
   * The waiting is the whole design. Resolving on the first answer would hand back a plain
   * lyric from a fast library while a word-synced one was 200ms behind it, so a usable answer
   * still waits FAST_MS for a better one, and a word-synced answer stops the round at once
   * because nothing beats it.
   *
   * What it must NOT do is give up on the clock alone. An earlier version started a 2.5s timer
   * when the round opened, which on a cold connection fired before any of the China-hosted
   * libraries had answered and reported "not found" while they were still running. The only
   * bound now is CALL_MS per library. */
  async function round(list, artist, title, durSec, good) {
    const settled = [];
    const runs = list.map((p) => call(p, artist, title, durSec).then((r) => { settled.push(r); return r; }));
    let chosen = null;

    await new Promise((done) => {
      let left = runs.length;
      let timer = null;
      let finished = false;
      const finish = () => { if (finished) return; finished = true; clearTimeout(timer); done(); };
      runs.forEach((r) => r.then((x) => {
        left -= 1;
        if (x.result && good(x.result)) {
          if (!chosen || better(x.result, chosen)) chosen = x.result;
          if (wordish(chosen)) return finish();
          // the first good answer opens a short window for a better one, and no longer
          if (!timer) timer = setTimeout(finish, FAST_MS);
        }
        if (left === 0) finish();
      }));
    });

    return { chosen, settled };
  }

  // more lines, and timed over untimed: that is the whole of what "better" means here
  function better(a, b) {
    const rank = (r) => (r.synced && ok(r.lines) ? 2 : ok(r.lines) || r.plainLyrics ? 1 : 0);
    const ra = rank(a);
    const rb = rank(b);
    return ra !== rb ? ra > rb : (a.lines?.length || 0) > (b.lines?.length || 0);
  }

  /* Every library at the same time, not in stages. Staging them -- the word-synced three, then
   * the other two, then LRCLIB -- is tidier and slower, and the slow part is the network, so
   * running them together costs nothing and usually answers in the time the quickest takes. */
  async function auto(artist, title, durSec) {
    const all = [P.betterlyrics, P.kugou, P.netease, P.lrclib, P.qqmusic, P.genius];
    const r = await round(all, artist, title, durSec, (x) => x.synced && ok(x.lines));
    if (r.chosen) return { lyrics: r.chosen, failed: false };

    // nothing came back with timings: take the fullest of whatever did answer
    const rest = r.settled.map((s) => s.result).filter((x) => x && (ok(x.lines) || x.plainLyrics || x.instrumental));
    rest.sort((a, b) => ((b.plainLyrics || '').length - (a.plainLyrics || '').length));
    if (rest.length) return { lyrics: rest[0], failed: false };

    return { lyrics: null, failed: r.settled.some((s) => s.failed) };
  }

  /* ---------- state ---------- */

  const cache = new Map(); // key -> { value, until }
  let state = { status: 'idle', lines: [], plain: '', synced: false, provider: '', providerName: '', instrumental: false, title: '', artist: '' };
  let choice = 'auto';
  let offset = 0;
  let token = 0;
  let last = '';

  const bridge = window.nova || {};
  const emit = () => window.dispatchEvent(new CustomEvent('island:lyrics'));

  Promise.resolve(bridge.store?.get?.('lyrics', 'provider')).then((v) => {
    if (typeof v === 'string' && PROVIDERS.some((p) => p.id === v)) { choice = v; emit(); }
  }).catch(() => {});
  Promise.resolve(bridge.store?.get?.('lyrics', 'offset')).then((v) => {
    if (typeof v === 'number' && Number.isFinite(v)) { offset = v; emit(); }
  }).catch(() => {});

  const keyOf = (artist, title) => `${choice}:${fold(artist)} - ${fold(title)}`;

  async function load(artist, title, durSec, force) {
    const key = keyOf(artist, title);
    if (!force) {
      const c = cache.get(key);
      if (c && c.until > Date.now()) {
        state = { ...c.value, title, artist };
        emit();
        return;
      }
    }
    const mine = ++token;
    state = { status: 'loading', lines: [], plain: '', synced: false, provider: '', providerName: '', instrumental: false, title, artist };
    emit();

    let got = null;
    let failed = false;
    try {
      if (choice === 'auto') {
        const r = await auto(artist, title, durSec);
        got = r.lyrics;
        failed = r.failed;
      } else {
        const r = await call(P[choice], artist, title, durSec);
        got = r.result && (ok(r.result.lines) || r.result.plainLyrics || r.result.instrumental) ? r.result : null;
        failed = r.failed;
      }
    } catch {
      failed = true;
    }
    if (mine !== token) return; // the track changed under us

    const value = got
      ? { status: 'found', lines: got.lines || [], plain: got.plainLyrics || '', synced: !!got.synced, provider: got.provider, providerName: got.providerName, instrumental: !!got.instrumental }
      : { status: 'none', lines: [], plain: '', synced: false, provider: '', providerName: '', instrumental: false };

    // a hit is kept for the session; a miss only briefly, because the words may be added tomorrow
    cache.set(key, { value, until: got ? Infinity : Date.now() + MISS_MS });
    state = { ...value, title, artist };
    emit();
  }

  /* The track the island is on drives this. media arrives several times a second, so the lookup is
   * keyed on title+artist and only a real change starts one. */
  function onMedia(m) {
    if (!m || !m.has || !m.title) {
      if (last) { last = ''; token++; state = { status: 'idle', lines: [], plain: '', synced: false, provider: '', providerName: '', instrumental: false, title: '', artist: '' }; emit(); }
      return;
    }
    const { artist, title } = normalize(m.artist || '', m.title);
    const id = `${artist} - ${title}`;
    if (id === last) return;
    last = id;
    load(artist, title, m.dur || 0, false);
  }

  if (bridge.onMedia) bridge.onMedia(onMedia);
  else window.addEventListener('island:media', (e) => onMedia(e.detail));

  /* ---------- what the pages read ---------- */

  window.islandLyrics = () => ({
    ...state,
    provider: state.provider,
    choice,
    offset,
    providers: PROVIDERS,
  });

  // which line is current, given where the track is: the last line whose time has passed
  window.islandLyricsAt = (sec) => {
    const t = sec - offset;
    const l = state.lines;
    if (!ok(l)) return -1;
    let lo = 0;
    let hi = l.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (l[mid].time <= t) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return found;
  };

  /* Shared with the artwork service: a cover looked up from a different reading of the title
   * than the words were would be a cover for a different song. */
  window.islandTrackName = (artist, title) => normalize(artist || '', title || '');

  window.islandLyricsProvider = (id) => {
    if (!PROVIDERS.some((p) => p.id === id) || id === choice) return;
    choice = id;
    bridge.store?.set?.('lyrics', 'provider', id);
    emit();
    if (state.title) load(state.artist, state.title, 0, false);
  };

  window.islandLyricsRefresh = () => {
    if (state.title) load(state.artist, state.title, 0, true);
  };

  window.islandLyricsOffset = (sec) => {
    offset = Math.round(Math.max(-30, Math.min(30, Number(sec) || 0)) * 10) / 10;
    bridge.store?.set?.('lyrics', 'offset', offset);
    emit();
  };
})();
