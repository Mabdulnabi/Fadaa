// Runs every store's tests. These need no Electron, no Rust and no WebView2: each store is made
// with an `io`, so the suites drive them over plain variables.
//
//   node nova-next/pages/miqat/run-tests.js
const { spawnSync } = require('child_process');
const path = require('path');

const suites = ['tasks-store.test.js', 'insights-store.test.js', 'mushaf-store.test.js'];
let failed = 0;
let total = 0;

for (const s of suites) {
  const r = spawnSync(process.execPath, [path.join(__dirname, s)], { encoding: 'utf8' });
  const out = r.stdout || '';
  const line = out.trim().split('\n').pop() || '';
  const m = line.match(/(\d+) passed, (\d+) failed/);
  if (m) total += Number(m[1]);
  if (r.status !== 0) {
    failed++;
    process.stdout.write(out);
    process.stderr.write(r.stderr || '');
  }
  console.log(`${r.status === 0 ? 'ok  ' : 'FAIL'}  ${s.padEnd(26)} ${line}`);
}

console.log(`\n${total} assertions across ${suites.length} suites, ${failed} suite(s) failing`);
process.exit(failed ? 1 : 0);
