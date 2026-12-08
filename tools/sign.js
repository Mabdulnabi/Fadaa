#!/usr/bin/env node
// Signs Fadaa's own catalog, news and plugin bundles with our Ed25519 key.
//
// The app only ever installs or shows a file this key has signed (nova-sign/src/lib.rs and
// signing.js hold the matching public key). The private key is NEVER in this repository: it
// lives outside it, and the path comes from FADAA_KEY or defaults to
// %USERPROFILE%\.fadaa\signing\fadaa-ed25519-private.pem.
//
//   node tools/sign.js catalog plugins-catalog.json   sign {plugins} into .sig
//   node tools/sign.js news news.json                 sign each item (everything but .sig)
//   node tools/sign.js bundle nova-next/plugins/x.nvp sign {manifest} into .sig
//   node tools/sign.js check                          verify every signed file in the repo
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { canonical } = require('../signing.js');

const KEY_PATH = process.env.FADAA_KEY
  || path.join(process.env.USERPROFILE || process.env.HOME, '.fadaa', 'signing', 'fadaa-ed25519-private.pem');

function privateKey() {
  if (!fs.existsSync(KEY_PATH)) {
    console.error(`No signing key at ${KEY_PATH}.\nSet FADAA_KEY, or generate one:\n  node -e "const c=require('crypto'),f=require('fs');const{privateKey}=c.generateKeyPairSync('ed25519');f.writeFileSync(process.argv[1],privateKey.export({type:'pkcs8',format:'pem'}))" <path>`);
    process.exit(1);
  }
  return crypto.createPrivateKey(fs.readFileSync(KEY_PATH));
}

const sign = (obj) => crypto.sign(null, Buffer.from(canonical(obj)), privateKey()).toString('base64');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const write = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');

const [cmd, file] = process.argv.slice(2);

if (cmd === 'catalog') {
  const cat = read(file);
  cat.sig = sign({ plugins: cat.plugins });
  write(file, cat);
  console.log(`signed ${cat.plugins.length} plugin(s) in ${file}`);
} else if (cmd === 'news') {
  const items = read(file);
  for (const item of items) {
    const body = { ...item };
    delete body.sig;
    item.sig = sign(body);
  }
  write(file, items);
  console.log(`signed ${items.length} news item(s) in ${file}`);
} else if (cmd === 'bundle') {
  const b = read(file);
  b.sig = sign(b.manifest);
  write(file, b);
  console.log(`signed ${b.manifest.id} ${b.manifest.version} in ${file}`);
} else if (cmd === 'check') {
  const { verify } = require('../signing.js');
  let bad = 0;
  const say = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'BAD '} ${what}`); };
  const cat = read('plugins-catalog.json');
  say(verify({ plugins: cat.plugins }, cat.sig), 'plugins-catalog.json');
  for (const item of read('news.json')) {
    const body = { ...item }; delete body.sig;
    say(verify(body, item.sig), `news: ${item.id}`);
  }
  const dir = 'nova-next/plugins';
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.nvp'))) {
    const b = read(path.join(dir, f));
    say(verify(b.manifest, b.sig), `bundle: ${f}`);
  }
  process.exit(bad ? 1 : 0);
} else {
  console.error('usage: sign.js catalog|news|bundle <file> | check');
  process.exit(2);
}
