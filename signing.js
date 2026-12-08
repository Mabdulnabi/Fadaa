// Fadaa's public key: the plugin catalog, every plugin bundle and every news item are signed with
// its private key, which is NEVER in this repository. Sign with tools/sign.js.
const crypto = require('crypto');

const PUBLIC_KEY = crypto.createPublicKey(`-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAG2nSz0rxix1MsKJNqA9lrJVfxDsHTuTo/3Ja561aQ4Q=
-----END PUBLIC KEY-----`);

// one fixed text for an object: keys sorted at every level, so the signature doesn't depend on
// how the file happens to be formatted
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

function verify(obj, sig) {
  try {
    return typeof sig === 'string' && crypto.verify(null, Buffer.from(canonical(obj)), PUBLIC_KEY, Buffer.from(sig, 'base64'));
  } catch {
    return false;
  }
}

module.exports = { canonical, verify };
