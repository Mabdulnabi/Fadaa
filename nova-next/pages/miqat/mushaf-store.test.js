// The sanitiser's tests, moved with it. It is the only thing standing between markup we
// downloaded and the island's DOM, so it is worth being sure about — and now that fetching and
// inflating belong to the channel, this is the whole of what the Mushaf module does on its own.
const path = require('path');
const fs = require('fs');

const { createMushaf, sanitize } = require(path.resolve(__dirname, 'mushaf-store.js'));

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); }
};
const throws = (name, input) => {
  try { sanitize(input); ok(name, false, 'it was accepted'); }
  catch { ok(name, true); }
};
const section = (t) => console.log('\n' + t);

section('a real page');
const real = fs.readFileSync(path.resolve(__dirname, 'mushaf-001.svg'), 'utf8');
let clean = '';
try { clean = sanitize(real); ok('page 1 passes', true); }
catch (e) { ok('page 1 passes', false, e.message); }
ok('it starts as an svg', clean.startsWith('<svg'));
ok('the xml declaration is dropped', !clean.includes('<?xml'));
ok('the ayah polygons survive', (clean.match(/ayahPolygon/g) || []).length === 7, (clean.match(/ayahPolygon/g) || []).length);
ok('the surah and ayah attributes survive', clean.includes('surah="1"') && clean.includes('ayah="1"'));
ok('the viewBox survives', clean.includes('viewBox="-53.3109 -198.4777 345 550"'));
ok('path data survives', clean.includes('d="M 181.08 18.31'));
ok('nothing grew', clean.length <= real.length, [clean.length, real.length]);

section('markup that must be refused');
throws('a script tag', '<svg><script>alert(1)</script></svg>');
throws('an onload handler', '<svg onload="alert(1)"><g></g></svg>');
throws('an inline style block', '<svg><style>*{display:none}</style></svg>');
throws('a foreignObject', '<svg><foreignObject><div>hi</div></foreignObject></svg>');
throws('an external image', '<svg><image href="https://evil.test/x.png"/></svg>');
throws('a use reference', '<svg><use xlink:href="#x"/></svg>');
throws('a link', '<svg><a href="https://evil.test">x</a></svg>');
throws('an unknown attribute', '<svg><path onclick="x" d="M0 0"/></svg>');
throws('a javascript: value', '<svg><path fill="javascript:alert(1)" d="M0 0"/></svg>');
throws('a data: value', '<svg><path fill="data:text/html,<script>" d="M0 0"/></svg>');
throws('angle brackets inside a value', '<svg><path d="M0 0" class="a<script>b"/></svg>');
throws('something that is not an svg at all', '<html><body>hi</body></html>');
throws('an unterminated tag', '<svg><path d="M0 0"');

section('markup that must be kept');
const kept = sanitize('<?xml version="1.0"?>\n<svg viewBox="0 0 10 10"><g class="a"><path class="ayahPolygon" surah="2" ayah="6" d="M0 0 L1 1 Z" fill-opacity="0"/></g></svg>');
ok('the structure survives', kept === '<svg viewBox="0 0 10 10"><g class="a"><path class="ayahPolygon" surah="2" ayah="6" d="M0 0 L1 1 Z" fill-opacity="0"/></g></svg>', kept);

// ---------------------------------------------------------------- the module around it
(async () => {
  section('the module');

  // the channel, in memory: it answers with the page we already have
  let saved = null;
  const calls = [];
  const io = {
    fetch: async (url, opts) => { calls.push({ url, opts }); return { text: real, cached: false }; },
    cacheInfo: async () => ({ files: 1, bytes: 33203 }),
    cacheClear: async () => true,
    load: async () => saved,
    save: (v) => { saved = JSON.parse(JSON.stringify(v)); },
    index: async () => [{ number: 1, nameArabic: 'الفاتحة', pageNumber: 1, juzNumber: 1 }],
    log: () => {},
  };

  const m = createMushaf(io);
  await m.start();
  ok('the surah index is loaded', m.index().length === 1);
  ok('it starts on page 1', m.getState().page === 1);
  ok('it knows how many pages there are', m.getState().pages === 604);

  const p = await m.page(1);
  ok('a page comes back checked', !!p.svg && p.svg.startsWith('<svg'), p.error);
  ok('it asked for the Brotli copy', calls[0].url.endsWith('/svg-br/001.svg.br'), calls[0].url);
  ok('and asked for it to be inflated', calls[0].opts.inflate === 'br');

  ok('page 0 is refused', (await m.page(0)).error === 'bad-page');
  ok('page 605 is refused', (await m.page(605)).error === 'bad-page');
  ok('a non-number is refused', (await m.page('x')).error === 'bad-page');

  m.setPage(42);
  ok('where you stopped is remembered', saved && saved.page === 42, saved);
  m.setPage(9999);
  ok('an impossible page is ignored', saved.page === 42);

  // a page that will not come down should not throw at the caller
  const bad = createMushaf({ ...io, fetch: async () => ({ error: 'timeout' }) });
  const r = await bad.page(5);
  ok('a failed fetch answers an error, not a throw', r.error === 'offline', r);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
