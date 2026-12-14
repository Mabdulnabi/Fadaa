//! A namespaced store and a cached fetch: the two channels a feature or a plugin needs, so that
//! neither ever has to add Rust of its own.
//!
//! The point is that `store-get` / `store-set` / `fetch-cache` are *generic*. A feature keeps its
//! logic in its page and its data here, under a namespace of its own; it never gets a channel
//! shaped like itself, so adding the next one costs nothing on this side.
//!
//! Everything is per-namespace on purpose. A namespace reaches its own folder and nothing else:
//!
//!   <data>/ns/<ns>/<key>.json      what store-get and store-set read and write
//!   <data>/cache/<ns>/<hash>       what fetch-cache keeps, as downloaded
//!
//! Names are checked, not trusted: a namespace or a key that is not plain lowercase letters,
//! digits and dashes is refused, so nothing can walk out of its folder with `..` or a drive
//! letter. And a fetch only reaches a host on ALLOWED.
use std::{cell::RefCell, fs, io::Read, path::PathBuf, rc::Rc};

use nova_core::{http, settings::Store};
use serde_json::{json, Value};

use crate::App;

/// Hosts a cached fetch may reach. Kept here, in the app, rather than taken from the caller: a
/// page asking for a URL must not be able to widen its own reach. Plugins will declare theirs in
/// a manifest, and that list will be checked against this one.
const ALLOWED: &[&str] = &["raw.githubusercontent.com"];

const MAX_BYTES: usize = 8 * 1024 * 1024;
const TIMEOUT_MS: i32 = 20_000;

/// A namespace or key as a folder name, or None when it isn't one we're willing to write.
fn safe(name: &str) -> Option<String> {
    let ok = !name.is_empty()
        && name.len() <= 40
        && name.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    ok.then(|| name.to_string())
}

/// The folder `<data>/<kind>/<ns>`, or None for a namespace we refuse.
fn folder(store: &Store, kind: &str, ns: &str) -> Option<PathBuf> {
    Some(store.file(kind).join(safe(ns)?))
}

/// What `<ns>` saved under `<key>`, or null when there is nothing (or it is not JSON).
pub fn get(store: &Store, ns: &str, key: &str) -> Value {
    let (Some(dir), Some(key)) = (folder(store, "ns", ns), safe(key)) else {
        return Value::Null;
    };
    Store::new(dir).load(&format!("{key}.json")).unwrap_or(Value::Null)
}

/// Saves `value` for `<ns>` under `<key>`. False when the names are refused or the write failed.
pub fn set(store: &Store, ns: &str, key: &str, value: &Value) -> bool {
    let (Some(dir), Some(key)) = (folder(store, "ns", ns), safe(key)) else {
        return false;
    };
    Store::new(dir).save(&format!("{key}.json"), value).is_ok()
}

/// FNV-1a, enough to name a cache file after its URL.
fn hash(s: &str) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in s.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x1000_0000_01b3);
    }
    format!("{h:016x}")
}

/// The host of an https URL, or None when it isn't one.
fn host_of(url: &str) -> Option<&str> {
    let rest = url.strip_prefix("https://")?;
    let host = rest.split(['/', '?', '#']).next()?;
    (!host.is_empty() && !host.contains('@')).then_some(host)
}

/// Brotli, with a cap on what it is allowed to turn into: a small file may claim to be a huge
/// one, and we are inflating something we downloaded.
fn inflate(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    brotli::Decompressor::new(bytes, 4096)
        .take(MAX_BYTES as u64 + 1)
        .read_to_end(&mut out)
        .map_err(|_| "not-brotli".to_string())?;
    if out.len() > MAX_BYTES {
        return Err("too-big".to_string());
    }
    Ok(out)
}

/// `url` as text, from `<ns>`'s cache or from the network and then into it. Blocking: call it
/// from a worker thread.
///
/// `opts.inflate == "br"` means the file is Brotli: it is kept compressed in the cache and
/// inflated on the way out, which is the point — a Mushaf page is 33 KB that way and 185 KB not,
/// and a whole mus̱ẖaf on disk is about 20 MB instead of 112.
///
/// Answers `{ text }`, or `{ error }` with one of: "bad-name", "bad-url", "host-not-allowed",
/// "too-big", "not-brotli", "not-text", "http <status>", or whatever the request itself said.
pub fn fetch_cache(store_dir: PathBuf, ns: &str, url: &str, opts: &Value) -> Value {
    let Some(ns) = safe(ns) else {
        return json!({ "error": "bad-name" });
    };
    let Some(host) = host_of(url) else {
        return json!({ "error": "bad-url" });
    };
    if !ALLOWED.contains(&host) {
        return json!({ "error": "host-not-allowed" });
    }
    let br = opts.get("inflate").and_then(Value::as_str) == Some("br");
    let dir = store_dir.join("cache").join(&ns);
    let file = dir.join(hash(url));

    let (bytes, cached) = match fs::read(&file) {
        Ok(b) => (b, true),
        Err(_) => {
            let r = match http::get(url, TIMEOUT_MS) {
                Ok(r) => r,
                Err(e) => return json!({ "error": e }),
            };
            if !r.ok() {
                return json!({ "error": format!("http {}", r.status) });
            }
            if r.body.len() > MAX_BYTES {
                return json!({ "error": "too-big" });
            }
            // kept as it came down, so a compressed file stays compressed on disk
            if fs::create_dir_all(&dir).is_ok() {
                let _ = fs::write(&file, &r.body);
            }
            (r.body, false)
        }
    };

    let bytes = if br {
        match inflate(&bytes) {
            Ok(b) => b,
            // a cached file that won't inflate is a cached file worth losing
            Err(e) => {
                let _ = fs::remove_file(&file);
                return json!({ "error": e });
            }
        }
    } else {
        bytes
    };
    match String::from_utf8(bytes) {
        Ok(text) => json!({ "text": text, "cached": cached }),
        Err(_) => json!({ "error": "not-text" }),
    }
}

/// Hosts the lyrics fetch may reach, and the scheme each is reached on. KuGou is plain `http`
/// because that is the only way its three endpoints answer; nothing secret is sent to them and
/// what comes back is read as text, never as markup, so a tampered answer is a wrong lyric and
/// not a way in.
///
/// This list is separate from ALLOWED for one reason: `fetch-cache` writes what it downloads to
/// disk forever, and lyrics must not be cached that way — a miss today would outlive the day the
/// words appear. `fetch-text` keeps nothing, and the page caches the hits itself.
const TEXT_HOSTS: &[(&str, &str)] = &[
    ("https", "lrclib.net"),
    ("https", "itunes.apple.com"),
    ("https", "api.deezer.com"),
    ("https", "api.betterlyrics.org"),
    ("https", "lyrics-api.boidu.dev"),
    ("https", "music.163.com"),
    ("https", "c.y.qq.com"),
    ("https", "genius.com"),
    ("http", "mobilecdn.kugou.com"),
    ("http", "krcs.kugou.com"),
    ("http", "lyrics.kugou.com"),
];

/// The scheme and host of `url`, for any scheme.
/// Hosts that serve cover art. Apple hands them out across is1..is5, Deezer across two names.
const ART_HOSTS: &[&str] = &[
    "is1-ssl.mzstatic.com",
    "is2-ssl.mzstatic.com",
    "is3-ssl.mzstatic.com",
    "is4-ssl.mzstatic.com",
    "is5-ssl.mzstatic.com",
    "cdn-images.dzcdn.net",
    "e-cdns-images.dzcdn.net",
];

fn parts_of(url: &str) -> Option<(&str, &str)> {
    let (scheme, rest) = url.split_once("://")?;
    let host = rest.split(['/', '?', '#']).next()?;
    (!host.is_empty() && !host.contains('@')).then_some((scheme, host))
}

/// `url` as text, straight from the network, for the lyrics providers. Blocking: call it from a
/// worker thread.
///
/// It takes headers because these providers need them: every one wants a browser `User-Agent`,
/// and NetEase and QQ Music answer nothing without a `Referer`. A page cannot set either itself
/// — both are forbidden header names in `fetch` — which is the reason this lives in Rust at all
/// and not in the page with the rest of the lyrics logic.
///
/// Only the names below are passed on. The caller picks their values but not which headers
/// exist, so a page cannot reach for a cookie or an authorization header through here.
///
/// Answers `{ text }`, or `{ error }` with one of: "bad-url", "host-not-allowed", "too-big",
/// "not-text", "http <status>", or whatever the request itself said.
pub fn fetch_text(url: &str, opts: &Value) -> Value {
    let Some((scheme, host)) = parts_of(url) else {
        return json!({ "error": "bad-url" });
    };
    if !TEXT_HOSTS.contains(&(scheme, host)) {
        return json!({ "error": "host-not-allowed" });
    }
    let mut headers = String::new();
    if let Some(given) = opts.get("headers").and_then(Value::as_object) {
        for name in ["User-Agent", "Referer", "Accept"] {
            if let Some(v) = given.get(name).and_then(Value::as_str) {
                // a newline here would be a second header of the caller's choosing
                if v.is_empty() || v.contains(['\r', '\n']) {
                    continue;
                }
                headers.push_str(&format!("{name}: {v}\r\n"));
            }
        }
    }
    let r = match http::request("GET", url, &headers, None, TIMEOUT_MS) {
        Ok(r) => r,
        Err(e) => return json!({ "error": e }),
    };
    if !r.ok() {
        return json!({ "error": format!("http {}", r.status) });
    }
    if r.body.len() > MAX_BYTES {
        return json!({ "error": "too-big" });
    }
    match String::from_utf8(r.body) {
        Ok(text) => json!({ "text": text }),
        Err(_) => json!({ "error": "not-text" }),
    }
}

/// A picture the person chose, as a data: URL.
///
/// Only something that really is a picture comes back: the bytes are sniffed, not the name, so
/// a text file renamed .png is refused rather than stored as one. The cap is what a record can
/// reasonably carry -- these are kept inside the log, and a log is something people copy about.
pub fn read_picture(path: &str) -> Value {
    const MAX: usize = 4 * 1024 * 1024;
    let Ok(bytes) = fs::read(path) else { return json!({ "error": "unreadable" }) };
    if bytes.len() > MAX {
        return json!({ "error": "too-big" });
    }
    let mime = match bytes.as_slice() {
        [0x89, b'P', b'N', b'G', ..] => "image/png",
        [b'G', b'I', b'F', ..] => "image/gif",
        [b'R', b'I', b'F', b'F', ..] => "image/webp",
        [0xFF, 0xD8, ..] => "image/jpeg",
        _ => return json!({ "error": "not-a-picture" }),
    };
    let name = std::path::Path::new(path).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    json!({ "data": format!("data:{};base64,{}", mime, nova_sys::media::base64(&bytes)), "name": name })
}

/// Writes text to the Downloads folder and says where it went.
///
/// The name is reduced to letters, digits, spaces, dots and dashes before it is used, and cut
/// short -- a page asking to write "..\\..\\startup\\x" gets a file called that, in
/// Downloads, rather than a file anywhere else. The suffix is always .csv. An existing file is
/// never written over: the name gets a number instead.
pub fn export_text(name: &str, body: &str) -> Value {
    const MAX: usize = 8 * 1024 * 1024;
    if body.len() > MAX {
        return json!({ "error": "too-big" });
    }
    let stem: String = name
        .trim_end_matches(".csv")
        .chars()
        .filter(|c| c.is_alphanumeric() || " .-_".contains(*c))
        .take(60)
        .collect();
    let stem = stem.trim().trim_matches('.').to_string();
    let stem = if stem.is_empty() { "export".to_string() } else { stem };
    let dir = PathBuf::from(nova_services::downloads::downloads_folder());
    if !dir.is_dir() {
        return json!({ "error": "no-folder" });
    }
    let mut file = dir.join(format!("{stem}.csv"));
    let mut n = 2;
    while file.exists() && n < 100 {
        file = dir.join(format!("{stem} ({n}).csv"));
        n += 1;
    }
    match fs::write(&file, body) {
        Ok(()) => json!({ "path": file.to_string_lossy() }),
        Err(e) => json!({ "error": e.to_string() }),
    }
}

/// A site's own mark, as a data: URL.
///
/// The page hands over a host and gets back that host's favicon -- the real logo, served by
/// the people whose logo it is. It cannot ask for anything else: the path is fixed here, so
/// this is no way to fetch arbitrary URLs through the app, and the host has to look like a
/// host before it is used at all. Kept on disk after the first time, like the covers.
pub fn fetch_favicon(store_dir: PathBuf, host: &str) -> Value {
    let h = host.trim().to_lowercase();
    let shaped = !h.is_empty()
        && h.len() <= 253
        && h.contains('.')
        && h.split('.').all(|l| !l.is_empty() && l.len() <= 63 && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'));
    if !shaped {
        return json!({ "error": "bad-host" });
    }
    fetch_image_at(store_dir, &format!("https://{h}/favicon.ico"))
}

/// A cover, as a data: URL the page can put straight in an `img`. The page's CSP allows
/// `data:` images and no remote ones, which is the point: the bytes come through here, where
/// the host is checked, instead of the page reaching out itself.
///
/// Kept on disk by URL and never fetched twice. The cover at a URL is that record's cover for
/// good, so unlike a lyric miss there is nothing here worth asking again.
pub fn fetch_image(store_dir: PathBuf, url: &str) -> Value {
    let Some((scheme, host)) = parts_of(url) else {
        return json!({ "error": "bad-url" });
    };
    if scheme != "https" || !ART_HOSTS.contains(&host) {
        return json!({ "error": "host-not-allowed" });
    }
    fetch_image_at(store_dir, url)
}

/// The fetching and caching itself, once something has decided the URL may be asked for.
fn fetch_image_at(store_dir: PathBuf, url: &str) -> Value {
    let dir = store_dir.join("cache").join("art");
    let file = dir.join(hash(url));
    let bytes = match fs::read(&file) {
        Ok(b) => b,
        Err(_) => {
            let r = match http::get(url, TIMEOUT_MS) {
                Ok(r) => r,
                Err(e) => return json!({ "error": e }),
            };
            if !r.ok() {
                return json!({ "error": format!("http {}", r.status) });
            }
            if r.body.len() > MAX_BYTES {
                return json!({ "error": "too-big" });
            }
            if fs::create_dir_all(&dir).is_ok() {
                let _ = fs::write(&file, &r.body);
            }
            r.body
        }
    };
    // sniffed from the bytes: the URL's extension is only the server's claim
    let mime = match bytes.as_slice() {
        [0x89, b'P', b'N', b'G', ..] => "image/png",
        [b'G', b'I', b'F', ..] => "image/gif",
        [b'R', b'I', b'F', b'F', ..] => "image/webp",
        [0xFF, 0xD8, ..] => "image/jpeg",
        // a favicon, which the browser engine draws as happily as any other picture
        [0x00, 0x00, 0x01, 0x00, ..] => "image/x-icon",
        [b'<', b's', b'v', b'g', ..] | [b'<', b'?', b'x', b'm', b'l', ..] => "image/svg+xml",
        _ => return json!({ "error": "not-an-image" }),
    };
    json!({ "data": format!("data:{};base64,{}", mime, nova_sys::media::base64(&bytes)) })
}

/// How much of the Mushaf (or anything else) a namespace is keeping, for Settings.
pub fn cache_info(store_dir: PathBuf, ns: &str) -> Value {
    let Some(ns) = safe(ns) else {
        return json!({ "files": 0, "bytes": 0 });
    };
    let dir = store_dir.join("cache").join(&ns);
    let (mut files, mut bytes) = (0u64, 0u64);
    if let Ok(entries) = fs::read_dir(&dir) {
        for e in entries.flatten() {
            if let Ok(m) = e.metadata() {
                if m.is_file() {
                    files += 1;
                    bytes += m.len();
                }
            }
        }
    }
    json!({ "files": files, "bytes": bytes })
}

/// Empties a namespace's cache. Its stored JSON is left alone: that is the user's own data.
pub fn cache_clear(store_dir: PathBuf, ns: &str) -> Value {
    let Some(ns) = safe(ns) else {
        return json!(false);
    };
    let dir = store_dir.join("cache").join(&ns);
    json!(!dir.exists() || fs::remove_dir_all(&dir).is_ok())
}

/// The channels that answer straight away. `fetch-cache` is not here: it goes to a worker thread
/// in the router, because it may touch the network.
pub fn channel(a: &Rc<RefCell<App>>, channel: &str, args: &[Value]) -> Option<Value> {
    let s = |i: usize| args.get(i).and_then(Value::as_str).unwrap_or("").to_string();
    let v = match channel {
        "store-get" => {
            let app = a.borrow();
            get(&app.core.store, &s(0), &s(1))
        }
        "store-set" => {
            let app = a.borrow();
            json!(set(&app.core.store, &s(0), &s(1), args.get(2).unwrap_or(&Value::Null)))
        }
        _ => return None,
    };
    Some(v)
}
