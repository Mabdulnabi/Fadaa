// The Mushaf, the store. Smaller than it was in the main process, because downloading, inflating
// and caching are the channel's job now (`io.fetch`), and what is left is the part that is really
// ours: the allowlist that rebuilds every downloaded page before it reaches the DOM.
//
// Made with an `io`:
//   fetch(url, opts)   -> { text } | { error }   the cached fetch, Brotli inflated
//   cacheInfo()        -> { files, bytes }
//   cacheClear()       -> true
//   load() / save(v)   -> where the reader stopped
//   index()            -> the 114 surahs
//   log(message)

(function (root) {
  'use strict';

  const RIWAYAH = 'hafs';
  const PAGES = 604;
  const BASE = `https://raw.githubusercontent.com/quran-ws/quran-svg/main/mushafs/${RIWAYAH}/kfqc`;
  // a page is ~185 KB inflated; this is the ceiling the sanitiser refuses above
  const MAX_BYTES = 4 * 1024 * 1024;

  // the only markup a Mushaf page may contain
  const ELEMENTS = new Set(['svg', 'g', 'path']);
  const ATTRS = new Set([
    'xmlns', 'xmlns:ayah', 'version', 'viewBox', 'xml:space',
    'transform', 'id', 'class', 'd', 'fill', 'fill-rule', 'fill-opacity',
    'ayah:x', 'ayah:y', 'number', 'ayah', 'surah',
  ]);

  // ---- the allowlist ----
  // Rebuilds the document from the tags it recognises. Anything outside the allowlist throws, so a
  // page that has changed shape is refused rather than quietly half-rendered.
  function sanitize(svg) {
    if (svg.length > MAX_BYTES) throw new Error('page too large');
    let out = '';
    let i = 0;
    while (i < svg.length) {
      const lt = svg.indexOf('<', i);
      if (lt === -1) break; // trailing text is whitespace between tags; drop it
      i = lt;
      // the XML declaration and comments carry nothing we need
      if (svg.startsWith('<?', i) || svg.startsWith('<!', i)) {
        const close = svg.indexOf('>', i);
        if (close === -1) throw new Error('unterminated declaration');
        i = close + 1;
        continue;
      }
      // find where the tag really ends: a > inside a quoted value does not close it
      let end = -1;
      let quote = '';
      for (let j = i + 1; j < svg.length; j++) {
        const c = svg[j];
        if (quote) {
          if (c === quote) quote = '';
        } else if (c === '"' || c === "'") {
          quote = c;
        } else if (c === '>') {
          end = j;
          break;
        }
      }
      if (end === -1) throw new Error('unterminated tag');
      const raw = svg.slice(i + 1, end);
      i = end + 1;

      const closing = raw.startsWith('/');
      const body = closing ? raw.slice(1) : raw;
      const name = (body.match(/^[a-zA-Z:]+/) || [''])[0].toLowerCase();
      if (!ELEMENTS.has(name)) throw new Error(`unexpected element <${name || '?'}>`);
      if (closing) {
        out += `</${name}>`;
        continue;
      }
      const selfClosing = /\/\s*$/.test(body);
      // attributes are all double-quoted in these files
      const rest = body.slice(name.length).replace(/\/\s*$/, '');
      let attrs = '';
      let found = 0;
      for (const m of rest.matchAll(/([a-zA-Z:_-]+)\s*=\s*"([^"]*)"/g)) {
        found++;
        const key = m[1];
        const value = m[2];
        if (!ATTRS.has(key)) throw new Error(`unexpected attribute ${key}`);
        if (/[<>]/.test(value)) throw new Error(`angle bracket in ${key}`);
        if (/^\s*(javascript|data|vbscript)\s*:/i.test(value)) throw new Error(`bad value for ${key}`);
        attrs += ` ${key}="${value}"`;
      }
      // every = in the tag has to have belonged to an attribute we just recognised; if one did
      // not, the tag is shaped in a way this parser does not understand, so refuse the page
      if (found !== (rest.match(/=/g) || []).length) throw new Error('malformed attributes');
      out += `<${name}${attrs}${selfClosing ? '/' : ''}>`;
    }
    if (!out.startsWith('<svg')) throw new Error('not an svg');
    return out;
  }

  function createMushaf(io) {
    const pad = (n) => String(n).padStart(3, '0');
    const validPage = (n) => Number.isInteger(n) && n >= 1 && n <= PAGES;

    let surahs = [];
    let state = { page: 1 };
    const pending = new Map(); // page -> promise, so two asks never fetch twice

    /// The page's markup, checked, or an error to show. The Brotli copy is asked for: it is a
    /// fifth of the size and the channel inflates it.
    function page(n) {
      if (!validPage(n)) return Promise.resolve({ page: n, error: 'bad-page' });
      if (pending.has(n)) return pending.get(n);
      const job = io
        .fetch(`${BASE}/svg-br/${pad(n)}.svg.br`, { inflate: 'br' })
        .then((r) => {
          if (r.error) throw new Error(r.error);
          // never trust what came down the wire, however it got here
          return { page: n, svg: sanitize(r.text), cached: !!r.cached };
        })
        .catch((e) => {
          io.log(`[mushaf] page ${n}: ${e.message}`);
          return { page: n, error: e.message === 'timeout' ? 'offline' : 'failed' };
        })
        .finally(() => pending.delete(n));
      pending.set(n, job);
      return job;
    }

    // the page after the one being read is usually the next one wanted
    function prefetch(n) {
      const next = n + 1;
      if (validPage(next) && !pending.has(next)) page(next).catch(() => {});
    }

    function setPage(n) {
      if (!validPage(n)) return;
      state.page = n;
      io.save(state);
    }

    async function start() {
      surahs = (await io.index()) || [];
      const saved = await io.load();
      if (saved && validPage(saved.page)) state.page = saved.page;
      const info = await io.cacheInfo();
      io.log(`mushaf: ${surahs.length} surahs, ${info.files} page(s) cached, last read ${state.page}`);
    }

    return {
      start,
      page,
      prefetch,
      setPage,
      getState: () => ({ ...state, pages: PAGES, riwayah: RIWAYAH }),
      index: () => surahs,
      cacheInfo: () => io.cacheInfo(),
      cacheClear: () => io.cacheClear(),
      // the tests stand on this one
      sanitize,
      PAGES,
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { createMushaf, sanitize };
  else root.createMushaf = createMushaf;
})(typeof globalThis !== 'undefined' ? globalThis : this);
