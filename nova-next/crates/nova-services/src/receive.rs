//! Receive from Phone: the phone's own browser, straight to this PC, over the local Wi-Fi.
//!
//! The other half of فضاء Link pairs two copies of this app. This half is for the device that
//! will never run it — a phone, somebody else's laptop, a tablet. It cannot be asked to install
//! anything or to read a six-digit code, so what it gets is an address it can type and a QR code
//! it can point a camera at, and the page it lands on is served by this PC.
//!
//! The rules that make that safe are few and strict:
//!
//!   * the server binds only to private or link-local IPv4 addresses of this machine — every one
//!     of them, each listener opened by name. Never 0.0.0.0, never a routable address. A PC with
//!     a VPN, Radmin or a tether has addresses a phone cannot reach alongside the one it can, and
//!     betting on a single address means betting on which interface holds the default route at
//!     that instant. The QR still names one address, the likeliest; the window lists the rest so
//!     the person can type another. Every address answers on the same token for the same five
//!     minutes, so listening on all of them adds no way in that one of them did not already open;
//!   * it is off until the person switches it on, and it switches itself off again after five
//!     minutes. "Receive mode active · Expires 4:57" is the whole security model made visible;
//!   * the address carries a token nobody can guess (`/u/<7 digits>`), and every other path on
//!     the port is a flat 404 — there is no listing, no browsing, no second page;
//!   * what arrives is capped, named by this side, and lands in one folder or on the shelf.
//!     Nothing it sends can choose where it goes or what it is called.
//!
//! This leg is plain HTTP, because a phone's browser cannot run the handshake the paired leg
//! uses and will not be taught to. It never leaves the local link, it is open for minutes at a
//! time, and the page says exactly that: direct transfer over local Wi-Fi, no internet.
use std::{
    io::{BufRead, BufReader, Read, Write},
    net::{Ipv4Addr, SocketAddrV4, TcpListener, TcpStream},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};

use serde_json::{json, Value};
use windows::Win32::{
    NetworkManagement::IpHelper::{GetAdaptersAddresses, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER, GAA_FLAG_SKIP_MULTICAST, IP_ADAPTER_ADDRESSES_LH},
    NetworkManagement::Ndis::IfOperStatusUp,
    Networking::WinSock::{AF_INET, SOCKADDR_IN},
};

use crate::ctx::{now_ms, Ctx};

/// The port the phone types. One number, the same every time, so it can be read off a screen.
pub const PORT: u16 = 8731;
/// How long receive mode stays open.
pub const WINDOW_MS: f64 = 5.0 * 60.0 * 1000.0;
/// The most one upload may be.
const MAX_UPLOAD: u64 = 512 * 1024 * 1024;
/// The most one request's headers may be.
const MAX_HEAD: usize = 16 * 1024;
/// The most text one send may carry.
const MAX_TEXT: usize = 256 * 1024;

/// What arrived, kept past the session that received it.
///
/// A five-minute window is the right life for an open port and the wrong life for the things that
/// came through it: a file you accepted at lunchtime is still a file you want to open at four. So
/// the port closes on the clock and the list does not -- it is written to the app's own folder and
/// read back whenever the window is opened.
const INBOX_FILE: &str = "link-inbox.json";
const INBOX_MAX: usize = 100;
/// the most this PC will have on the page for the phone at once
const OUT_MAX: usize = 50;
/// of a received text, what is kept to copy later. Past this it is a paste gone wrong, and the
/// clipboard already took the whole of it when it landed.
const KEEP_TEXT: usize = 32 * 1024;

/// Private or link-local IPv4 only: the receive port is never opened on a routable address.
fn local_ip(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    o[0] == 10 || (o[0] == 172 && (16..=31).contains(&o[1])) || (o[0] == 192 && o[1] == 168) || (o[0] == 169 && o[1] == 254) || o[0] == 127
}

/// Every private or link-local IPv4 this machine holds, with the adapter each one sits on, the
/// default route's address first.
///
/// Probing a gateway tells you one address: the one whose interface the route table picks right
/// now. This machine has two interfaces to the same phone — a USB tether that shows up as
/// "Ethernet" and the hotspot as "Wi-Fi" — and they swap. So the adapters are read instead of
/// guessed at, and the port is opened on all of them.
pub fn private_ips() -> Vec<(Ipv4Addr, String)> {
    let mut out: Vec<(Ipv4Addr, String)> = Vec::new();
    let mut size = 32 * 1024u32;
    let mut buf = vec![0u8; size as usize];
    unsafe {
        let flags = GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER;
        if GetAdaptersAddresses(AF_INET.0 as u32, flags, None, Some(buf.as_mut_ptr() as *mut _), &mut size) != 0 {
            buf.resize(size as usize, 0);
            if GetAdaptersAddresses(AF_INET.0 as u32, flags, None, Some(buf.as_mut_ptr() as *mut _), &mut size) != 0 {
                return out;
            }
        }
        let mut a = buf.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;
        while !a.is_null() {
            let ad = &*a;
            if ad.OperStatus == IfOperStatusUp {
                let via = ad.FriendlyName.to_string().unwrap_or_default();
                let mut u = ad.FirstUnicastAddress;
                while !u.is_null() {
                    let sa = (*u).Address.lpSockaddr;
                    if !sa.is_null() && (*sa).sa_family == AF_INET {
                        let b = (*(sa as *const SOCKADDR_IN)).sin_addr.S_un.S_un_b;
                        let ip = Ipv4Addr::new(b.s_b1, b.s_b2, b.s_b3, b.s_b4);
                        // the guarantee this module is built on: private or link-local only, and
                        // a routable address is never bound whatever adapter it is sitting on
                        if local_ip(ip) && !ip.is_loopback() && !out.iter().any(|(o, _)| *o == ip) {
                            out.push((ip, via.clone()));
                        }
                    }
                    u = (*u).Next;
                }
            }
            a = ad.Next;
        }
    }
    // the default route's address goes in the QR, so it leads the list
    if let Some(first) = wifi_ip() {
        if let Some(i) = out.iter().position(|(o, _)| *o == first) {
            out.swap(0, i);
        }
    }
    out
}

/// This machine's own address on the Wi-Fi it is actually using. A connect() on a UDP socket
/// picks the interface the route table would use, and sends nothing.
pub fn wifi_ip() -> Option<Ipv4Addr> {
    // the interface the default route uses first: that is the Wi-Fi the phone is also on. A PC
    // with Docker or WSL has private addresses on adapters no phone can reach (172.17.x), and
    // probing those ranges directly would hand one of them out as the address to type.
    for probe in ["1.1.1.1:9", "8.8.8.8:9", "192.168.1.1:9", "10.0.0.1:9", "172.16.0.1:9", "172.20.0.1:9", "169.254.1.1:9"] {
        if let Ok(s) = std::net::UdpSocket::bind("0.0.0.0:0") {
            if s.connect(probe).is_ok() {
                if let Ok(std::net::SocketAddr::V4(a)) = s.local_addr() {
                    if local_ip(*a.ip()) && !a.ip().is_loopback() {
                        return Some(*a.ip());
                    }
                }
            }
        }
    }
    None
}

fn digits(n: usize) -> String {
    let mut b = vec![0u8; n];
    getrandom::getrandom(&mut b).expect("the system random source");
    b.iter().map(|x| char::from(b'0' + x % 10)).collect()
}

/// Where what arrives should go.
#[derive(Clone, Copy, PartialEq)]
pub enum Into {
    /// the shelf (the File Shelf tab's own receive mode)
    Shelf,
    /// a folder in Downloads (فضاء Link's)
    Folder,
}

struct Session {
    token: String,
    /// the address in the QR: the default route's, the one a phone on this Wi-Fi most likely reaches
    ip: Ipv4Addr,
    /// every address the port is actually open on, with the adapter each sits on, so the window
    /// can offer another when the first one does not open
    addrs: Vec<Value>,
    until: f64,
    into: Into,
    /// the QR of the address, as an SVG path the page can draw
    qr: Value,
    got: Vec<Value>,
    /// What this PC is putting on the page for the phone to take. The QR only ever went one
    /// way -- the phone pushed, the PC received -- and a person with a file on the laptop and a
    /// phone in their hand had no way back. This is that way: the PC sets things down, the page
    /// lists them, the phone takes what it wants. Nothing is pushed at the phone.
    out: Vec<Value>,
}

pub struct Receive {
    ctx: Ctx,
    live: Mutex<Option<Session>>,
    serving: AtomicBool,
    /// bumped when a session ends, so the thread of an old one stops answering
    epoch: AtomicU64,
    /// files that arrived, for whoever asked for the session (the shelf adds them to itself)
    pub on_file: Mutex<Option<Arc<dyn Fn(&str) + Send + Sync>>>,
}

impl Receive {
    pub fn new(ctx: Ctx) -> Arc<Receive> {
        Arc::new(Receive { ctx, live: Mutex::new(None), serving: AtomicBool::new(false), epoch: AtomicU64::new(0), on_file: Mutex::new(None) })
    }

    /// Put a text on the page for the phone to take.
    pub fn offer_text(&self, text: &str) -> bool {
        if text.trim().is_empty() {
            return false;
        }
        let item = json!({
            "id": format!("o{}", digits(8)),
            "kind": "text",
            "name": text.chars().take(80).collect::<String>(),
            "text": text.chars().take(KEEP_TEXT).collect::<String>(),
        });
        self.offer(item)
    }

    /// Put files on the page. The path is kept, not the bytes: the file is read when the phone
    /// asks for it, so offering a folder of videos costs nothing until one is taken.
    pub fn offer_files(&self, paths: &[String]) -> bool {
        let mut any = false;
        for p in paths {
            let path = std::path::Path::new(p);
            let Ok(meta) = std::fs::metadata(path) else { continue };
            if !meta.is_file() {
                continue;
            }
            any |= self.offer(json!({
                "id": format!("o{}", digits(8)),
                "kind": "file",
                "name": path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
                "path": p,
                "bytes": meta.len(),
            }));
        }
        any
    }

    fn offer(&self, item: Value) -> bool {
        let mut live = self.live.lock().unwrap();
        let Some(s) = live.as_mut() else { return false };
        s.out.retain(|o| o.get("id") != item.get("id"));
        s.out.push(item);
        s.out.truncate(OUT_MAX);
        drop(live);
        self.changed();
        true
    }

    /// Where what arrives lands, changed while the window is open.
    ///
    /// It is only where a file is written, so nothing about the open port depends on it: the
    /// token, the QR and the clock all stay as they are. A phone that scanned a minute ago is
    /// still talking to the same session -- the next file simply lands somewhere else.
    pub fn set_into(&self, into: Into) {
        let mut live = self.live.lock().unwrap();
        if let Some(s) = live.as_mut() {
            s.into = into;
        }
        drop(live);
        self.changed();
    }

    /// Take one back off the page. The phone cannot see it after this.
    pub fn unoffer(&self, id: &str) {
        let mut live = self.live.lock().unwrap();
        if let Some(s) = live.as_mut() {
            s.out.retain(|o| o.get("id").and_then(Value::as_str) != Some(id));
        }
        drop(live);
        self.changed();
    }

    /// Everything that has arrived, newest first, across every session.
    pub fn inbox(&self) -> Value {
        let items = self.ctx.store().load(INBOX_FILE).and_then(|v| v.get("items").cloned()).unwrap_or_else(|| json!([]));
        // a file the person has since moved or deleted is said to be gone rather than quietly
        // offered: an Open that does nothing is worse than a line that admits the file left
        let items: Vec<Value> = items
            .as_array()
            .map(|a| {
                a.iter()
                    .map(|it| {
                        let mut it = it.clone();
                        if let Some(p) = it.get("path").and_then(Value::as_str) {
                            let here = std::path::Path::new(p).is_file();
                            it["here"] = json!(here);
                        }
                        it
                    })
                    .collect()
            })
            .unwrap_or_default();
        json!({ "items": items })
    }

    fn inbox_write(&self, items: Vec<Value>) {
        let _ = self.ctx.store().save(INBOX_FILE, &json!({ "v": 1, "items": items }));
        self.changed();
    }

    fn inbox_push(&self, item: Value) {
        let mut items: Vec<Value> = self
            .ctx
            .store()
            .load(INBOX_FILE)
            .and_then(|v| v.get("items").and_then(Value::as_array).cloned())
            .unwrap_or_default();
        items.insert(0, item);
        items.truncate(INBOX_MAX);
        self.inbox_write(items);
    }

    /// One line out of the list. The file itself is left where it is: this list is a record of
    /// what arrived, and forgetting the record is not the same as throwing the file away.
    pub fn forget(&self, id: &str) {
        let items: Vec<Value> = self
            .ctx
            .store()
            .load(INBOX_FILE)
            .and_then(|v| v.get("items").and_then(Value::as_array).cloned())
            .unwrap_or_default()
            .into_iter()
            .filter(|it| it.get("id").and_then(Value::as_str) != Some(id))
            .collect();
        self.inbox_write(items);
    }

    pub fn clear_inbox(&self) {
        self.inbox_write(Vec::new());
    }

    /// What the island draws: the address, the QR, how long is left, and what has arrived.
    pub fn state(&self) -> Value {
        let live = self.live.lock().unwrap();
        match live.as_ref().filter(|s| s.until > now_ms()) {
            Some(s) => json!({
                "on": true,
                "url": format!("{}:{}/u/{}", s.ip, PORT, s.token),
                "ip": s.ip.to_string(),
                "port": PORT,
                "token": s.token,
                "until": s.until,
                "left": ((s.until - now_ms()) / 1000.0).max(0.0).round(),
                "into": if s.into == Into::Shelf { "shelf" } else { "folder" },
                "qr": s.qr,
                "addrs": s.addrs,
                "got": s.got,
                "out": s.out,
                "device": device_name(),
            }),
            // the address the panel shows before it is switched on: the default route's where
            // there is one, otherwise whatever private address this PC does hold
            None => json!({ "on": false, "device": device_name(), "ip": private_ips().first().map(|(i, _)| i.to_string()) }),
        }
    }

    fn changed(&self) {
        self.ctx.send("receive", self.state());
    }

    /// Switch receive mode on for five minutes. Returns false when this PC has no private
    /// address to open it on — there is no Wi-Fi to be on, and saying so beats a dead QR code.
    pub fn start(self: &Arc<Self>, into: Into) -> bool {
        let found = private_ips();
        if found.is_empty() {
            self.ctx.send("receive", json!({ "on": false, "error": "no-wifi", "device": device_name() }));
            return false;
        }
        let token = digits(7);

        // one listener per address, each bound by name. A phone reaches this PC on whichever of
        // them it shares a network with, and nothing has to guess which that is.
        let mut open: Vec<(Ipv4Addr, String, TcpListener)> = Vec::new();
        for (ip, via) in found {
            match TcpListener::bind(SocketAddrV4::new(ip, PORT)) {
                Ok(l) => open.push((ip, via, l)),
                Err(e) => nova_core::log::info(&format!("[receive] can't open {ip}:{PORT} ({via}): {e}")),
            }
        }
        let Some((ip, _, _)) = open.first() else {
            self.ctx.send("receive", json!({ "on": false, "error": "port", "device": device_name() }));
            return false;
        };
        let ip = *ip;

        let url = format!("http://{ip}:{PORT}/u/{token}");
        let qr = qr_of(&url);
        let addrs: Vec<Value> = open.iter().map(|(i, via, _)| json!({ "url": format!("{i}:{PORT}/u/{token}"), "ip": i.to_string(), "via": via })).collect();
        let epoch = self.epoch.fetch_add(1, Ordering::Relaxed) + 1;
        nova_core::log::info(&format!("[receive] open for five minutes on: {}", open.iter().map(|(i, v, _)| format!("{i} ({v})")).collect::<Vec<_>>().join(", ")));
        *self.live.lock().unwrap() = Some(Session { token, ip, addrs, until: now_ms() + WINDOW_MS, into, qr, got: Vec::new(), out: Vec::new() });
        self.serving.store(true, Ordering::Relaxed);

        for (_, _, listener) in open {
            let me = self.clone();
            std::thread::spawn(move || {
                let _ = listener.set_nonblocking(true);
                loop {
                    if me.epoch.load(Ordering::Relaxed) != epoch {
                        break;
                    }
                    let over = me.live.lock().unwrap().as_ref().is_none_or(|s| s.until <= now_ms());
                    if over {
                        break;
                    }
                    match listener.accept() {
                        Ok((sock, from)) => {
                            // only a device on this Wi-Fi, never anything routable
                            if !local_ip(*from.ip().to_string().parse::<Ipv4Addr>().as_ref().unwrap_or(&Ipv4Addr::UNSPECIFIED)) {
                                continue;
                            }
                            let me2 = me.clone();
                            std::thread::spawn(move || me2.serve(sock));
                        }
                        // a refused or half-open connection is not a reason to shut the window: only
                        // the clock and the person's own "Done" end a session
                        Err(_) => std::thread::sleep(Duration::from_millis(120)),
                    }
                }
                // the listener is dropped here, which is what actually closes this address: every
                // thread watches the same epoch, so one stop() closes all of them
            });
        }

        // ...and the countdown the island shows, so it ticks even with nothing arriving
        let me = self.clone();
        std::thread::spawn(move || {
            while me.epoch.load(Ordering::Relaxed) == epoch {
                std::thread::sleep(Duration::from_millis(1000));
                let over = me.live.lock().unwrap().as_ref().is_none_or(|s| s.until <= now_ms());
                if over {
                    break;
                }
                me.changed();
            }
            me.stop();
        });

        self.changed();
        true
    }

    /// "Done", or the five minutes running out: the port closes and the address is dead.
    pub fn stop(self: &Arc<Self>) {
        // ...and nothing else ends it. Taking the session is a side effect, so it must happen
        // only when there is one to take, never as half of a condition.
        let had = self.live.lock().unwrap().take().is_some();
        if !had && !self.serving.load(Ordering::Relaxed) {
            return;
        }
        self.serving.store(false, Ordering::Relaxed);
        self.epoch.fetch_add(1, Ordering::Relaxed);
        nova_core::log::info("[receive] closed");
        self.changed();
    }

    pub fn on(&self) -> bool {
        self.live.lock().unwrap().as_ref().is_some_and(|s| s.until > now_ms())
    }

    // ---------------------------------------------------------------- the server

    fn token_ok(&self, path: &str) -> bool {
        let live = self.live.lock().unwrap();
        live.as_ref().filter(|s| s.until > now_ms()).is_some_and(|s| path.starts_with(&format!("/u/{}", s.token)))
    }

    fn serve(self: Arc<Self>, mut sock: TcpStream) {
        let _ = sock.set_read_timeout(Some(Duration::from_secs(120)));
        let _ = sock.set_write_timeout(Some(Duration::from_secs(120)));
        let mut r = BufReader::new(match sock.try_clone() {
            Ok(s) => s,
            Err(_) => return,
        });

        let mut head = String::new();
        let mut line = String::new();
        if r.read_line(&mut line).is_err() {
            return;
        }
        let mut parts = line.split_whitespace();
        let (method, path) = (parts.next().unwrap_or("").to_string(), parts.next().unwrap_or("").to_string());
        let mut len: u64 = 0;
        let mut ctype = String::new();
        loop {
            let mut l = String::new();
            if r.read_line(&mut l).is_err() || l == "\r\n" || l == "\n" || l.is_empty() || head.len() > MAX_HEAD {
                break;
            }
            let lower = l.to_ascii_lowercase();
            if let Some(v) = lower.strip_prefix("content-length:") {
                len = v.trim().parse().unwrap_or(0);
            }
            if let Some(v) = lower.strip_prefix("content-type:") {
                ctype = v.trim().to_string();
            }
            head.push_str(&l);
        }

        // every path but this session's own is a flat 404: there is nothing else on this port
        if !self.token_ok(&path) {
            let _ = sock.write_all(b"HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n");
            return;
        }
        // the query is the file's name, not part of the route
        let route = path.split('?').next().unwrap_or("");
        let tail = route.rsplit('/').next().unwrap_or("");

        match (method.as_str(), tail) {
            // the page is what any GET that is not one of this session's own routes gets
            ("GET", _) if !matches!(tail, "state" | "outbox" | "take") => {
                let body = self.page();
                let _ = sock.write_all(format!("HTTP/1.1 200 OK\r\ncontent-type: text/html; charset=utf-8\r\ncontent-length: {}\r\ncache-control: no-store\r\nconnection: close\r\n\r\n", body.len()).as_bytes());
                let _ = sock.write_all(body.as_bytes());
            }
            ("GET", "state") => {
                let left = self.live.lock().unwrap().as_ref().map(|s| ((s.until - now_ms()) / 1000.0).max(0.0).round()).unwrap_or(0.0);
                let body = json!({ "device": device_name(), "left": left }).to_string();
                let _ = sock.write_all(format!("HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n", body.len()).as_bytes());
                let _ = sock.write_all(body.as_bytes());
            }
            // what this PC is offering, as the phone asks for it every couple of seconds
            ("GET", "outbox") => {
                let items: Vec<Value> = self
                    .live
                    .lock()
                    .unwrap()
                    .as_ref()
                    .map(|s| {
                        s.out
                            .iter()
                            .map(|o| json!({
                                "id": o.get("id"),
                                "kind": o.get("kind"),
                                "name": o.get("name"),
                                "text": o.get("text"),
                                "bytes": o.get("bytes"),
                            }))
                            .collect()
                    })
                    .unwrap_or_default();
                let body = json!({ "items": items }).to_string();
                let _ = sock.write_all(format!("HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncache-control: no-store\r\ncontent-length: {}\r\nconnection: close\r\n\r\n", body.len()).as_bytes());
                let _ = sock.write_all(body.as_bytes());
            }
            // one of them, by the id the list gave. A path never crosses the wire: the phone
            // names a thing this PC chose to offer, and this PC decides which file that was.
            ("GET", "take") => {
                let want = path.split("id=").nth(1).unwrap_or("").split('&').next().unwrap_or("").to_string();
                let found = self
                    .live
                    .lock()
                    .unwrap()
                    .as_ref()
                    .and_then(|s| s.out.iter().find(|o| o.get("id").and_then(Value::as_str) == Some(want.as_str())).cloned());
                let Some(item) = found.filter(|i| i.get("kind").and_then(Value::as_str) == Some("file")) else {
                    let _ = sock.write_all(b"HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n");
                    return;
                };
                let p = item.get("path").and_then(Value::as_str).unwrap_or("");
                let name = item.get("name").and_then(Value::as_str).unwrap_or("file");
                let Ok(mut f) = std::fs::File::open(p) else {
                    let _ = sock.write_all(b"HTTP/1.1 410 Gone\r\ncontent-length: 0\r\nconnection: close\r\n\r\n");
                    return;
                };
                let size = f.metadata().map(|m| m.len()).unwrap_or(0);
                // the name goes in quotes with its quotes and backslashes escaped, and never a
                // line break: a header the file's own name could break is a header it could forge
                let safe: String = name.chars().filter(|c| !c.is_control()).map(|c| if c == '"' || c == '\\' { '_' } else { c }).collect();
                let head = format!(
                    "HTTP/1.1 200 OK\r\ncontent-type: application/octet-stream\r\ncontent-length: {size}\r\ncontent-disposition: attachment; filename=\"{safe}\"\r\nconnection: close\r\n\r\n"
                );
                let _ = sock.write_all(head.as_bytes());
                let _ = std::io::copy(&mut f, &mut sock);
            }
            ("POST", "text") => {
                if len > MAX_TEXT as u64 {
                    let _ = sock.write_all(b"HTTP/1.1 413 Payload Too Large\r\ncontent-length: 0\r\nconnection: close\r\n\r\n");
                    return;
                }
                let mut buf = vec![0u8; len as usize];
                if r.read_exact(&mut buf).is_ok() {
                    let text = String::from_utf8_lossy(&buf).to_string();
                    if !text.is_empty() {
                        nova_sys::clip::write_text(&text);
                        self.arrived(json!({
                            "id": format!("r{}", digits(10)),
                            "kind": "text",
                            "name": text.chars().take(200).collect::<String>(),
                            // kept whole so it can be copied or sent on later; the clipboard got
                            // it the moment it landed, but a clipboard is one deep
                            "text": text.chars().take(KEEP_TEXT).collect::<String>(),
                            "at": now_ms(),
                        }));
                    }
                }
                let _ = sock.write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 2\r\nconnection: close\r\n\r\nok");
            }
            ("POST", "file") => {
                let name = file_name(&path, &head);
                if len == 0 || len > MAX_UPLOAD {
                    let _ = sock.write_all(b"HTTP/1.1 413 Payload Too Large\r\ncontent-length: 0\r\nconnection: close\r\n\r\n");
                    return;
                }
                match self.write_upload(&mut r, &name, len, &ctype) {
                    Some(path) => {
                        if let Some(f) = self.on_file.lock().unwrap().as_ref() {
                            f(&path);
                        }
                        self.arrived(json!({ "id": format!("r{}", digits(10)), "kind": "file", "name": name, "path": path, "bytes": len, "at": now_ms() }));
                        let _ = sock.write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 2\r\nconnection: close\r\n\r\nok");
                    }
                    None => {
                        let _ = sock.write_all(b"HTTP/1.1 500 Internal Server Error\r\ncontent-length: 0\r\nconnection: close\r\n\r\n");
                    }
                }
            }
            _ => {
                let _ = sock.write_all(b"HTTP/1.1 405 Method Not Allowed\r\ncontent-length: 0\r\nconnection: close\r\n\r\n");
            }
        }
    }

    fn write_upload(&self, r: &mut BufReader<TcpStream>, name: &str, len: u64, _ctype: &str) -> Option<String> {
        let into = self.live.lock().unwrap().as_ref()?.into;
        let dir = inbox(into);
        std::fs::create_dir_all(&dir).ok()?;
        let path = free_path(&dir, name);
        let mut f = std::fs::File::create(&path).ok()?;
        let mut left = len;
        let mut buf = vec![0u8; 64 * 1024];
        while left > 0 {
            let want = buf.len().min(left as usize);
            let n = r.read(&mut buf[..want]).ok()?;
            if n == 0 {
                return None;
            }
            f.write_all(&buf[..n]).ok()?;
            left -= n as u64;
        }
        Some(path.to_string_lossy().to_string())
    }

    fn arrived(&self, item: Value) {
        if let Some(s) = self.live.lock().unwrap().as_mut() {
            s.got.insert(0, item.clone());
            s.got.truncate(20);
        }
        self.inbox_push(item);
    }

    /// The page the phone lands on. It is served from this PC and nowhere else, so it carries no
    /// address of its own: every request it makes is relative to where it came from.
    fn page(&self) -> String {
        PHONE_PAGE.replace("__DEVICE__", &html(&device_name()))
    }
}

fn device_name() -> String {
    std::env::var("COMPUTERNAME").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "This PC".into())
}

fn html(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// Where what arrives lands.
/// True when this path is one the inbox itself put there.
///
/// The window names a path and the app opens it, so the app has to be the one that decides what
/// may be opened: a page that could name any path would be a page that could open anything on
/// this disk. Only the two folders فضاء Link writes into count, and only a file that is still
/// there.
pub fn ours(path: &str) -> bool {
    // resolved first, both sides. Compared as written, "Fadaa Link\..\anything" starts with the
    // inbox folder component for component and would have walked straight back out of it; a
    // resolved path has no ".." left to walk with.
    let Ok(p) = std::fs::canonicalize(path) else { return false };
    p.is_file() && [Into::Folder, Into::Shelf].into_iter().any(|i| std::fs::canonicalize(inbox(i)).is_ok_and(|d| p.starts_with(d)))
}

fn inbox(into: Into) -> std::path::PathBuf {
    let home = std::env::var("USERPROFILE").unwrap_or_else(|_| ".".into());
    let d = std::path::Path::new(&home).join("Downloads");
    match into {
        Into::Shelf => d.join("Fadaa Shelf"),
        Into::Folder => d.join("Fadaa Link"),
    }
}

/// The phone names the file; this side decides what that name may be.
fn safe_name(raw: &str) -> String {
    let base = raw.rsplit(['/', '\\']).next().unwrap_or("file");
    let s: String = base.chars().filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*' | '\0')).take(120).collect();
    let s = s.trim().trim_matches('.').trim().to_string();
    const BAD: &[&str] = &["CON", "PRN", "AUX", "NUL", "COM1", "COM2", "LPT1", "LPT2"];
    let stem = s.split('.').next().unwrap_or("").to_uppercase();
    if s.is_empty() || BAD.contains(&stem.as_str()) {
        "file".into()
    } else {
        s
    }
}

/// The name comes in the path (?name=) or an x-file-name header, percent-decoded, then cleaned.
fn file_name(path: &str, head: &str) -> String {
    let from_head = head
        .lines()
        .find(|l| l.to_ascii_lowercase().starts_with("x-file-name:"))
        .and_then(|l| l.split_once(':'))
        .map(|(_, v)| v.trim().to_string());
    let from_query = path.split_once("?name=").map(|(_, v)| v.split('&').next().unwrap_or("").to_string());
    safe_name(&percent(&from_head.or(from_query).unwrap_or_default()))
}

fn percent(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(if b[i] == b'+' { b' ' } else { b[i] });
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn free_path(dir: &std::path::Path, name: &str) -> std::path::PathBuf {
    let p = dir.join(name);
    if !p.exists() {
        return p;
    }
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() => (s.to_string(), format!(".{e}")),
        _ => (name.to_string(), String::new()),
    };
    for i in 2..1000 {
        let p = dir.join(format!("{stem} ({i}){ext}"));
        if !p.exists() {
            return p;
        }
    }
    dir.join(format!("{stem} ({}){ext}", now_ms() as u64))
}

/// The address as a QR: the modules as rows of runs, so the page draws it with rectangles and
/// needs no image, no canvas and no library of its own.
fn qr_of(url: &str) -> Value {
    use qrcode::{EcLevel, QrCode};
    let Ok(code) = QrCode::with_error_correction_level(url.as_bytes(), EcLevel::M) else {
        return Value::Null;
    };
    let w = code.width();
    let colors = code.to_colors();
    let mut rows = Vec::with_capacity(w);
    for y in 0..w {
        // each row as [start, length] runs of dark modules: far less to send than w*w booleans
        let mut runs: Vec<Value> = Vec::new();
        let mut x = 0;
        while x < w {
            if colors[y * w + x] == qrcode::Color::Dark {
                let start = x;
                while x < w && colors[y * w + x] == qrcode::Color::Dark {
                    x += 1;
                }
                runs.push(json!([start, x - start]));
            } else {
                x += 1;
            }
        }
        rows.push(Value::Array(runs));
    }
    json!({ "w": w, "rows": rows })
}

/// The page the phone sees. One file, no network of its own, no fonts and no scripts from
/// anywhere: it is served by this PC over the local Wi-Fi and talks only back to it.
const PHONE_PAGE: &str = include_str!("receive-page.html");

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_port_is_only_opened_on_a_private_address() {
        assert!(local_ip(Ipv4Addr::new(192, 168, 1, 5)));
        assert!(local_ip(Ipv4Addr::new(172, 20, 10, 8)));
        assert!(!local_ip(Ipv4Addr::new(172, 32, 10, 8)));
        assert!(!local_ip(Ipv4Addr::new(8, 8, 8, 8)));
    }

    #[test]
    fn a_phone_cannot_choose_where_its_file_lands() {
        assert_eq!(safe_name("../../Windows/evil.dll"), "evil.dll");
        assert_eq!(safe_name("C:\\x\\a.jpg"), "a.jpg");
        assert_eq!(safe_name(" .. "), "file");
        assert_eq!(file_name("/u/1234567/file?name=my%20photo.jpg", ""), "my photo.jpg");
        assert_eq!(file_name("/u/1234567/file", "x-file-name: ../../boot.ini\r\n"), "boot.ini");
    }

    #[test]
    fn the_token_is_seven_digits_and_not_the_same_twice() {
        let a = digits(7);
        assert_eq!(a.len(), 7);
        assert!(a.bytes().all(|b| b.is_ascii_digit()));
        assert_ne!(a, digits(7));
    }

    #[test]
    fn the_address_turns_into_a_qr() {
        let q = qr_of("http://192.168.1.5:8731/u/5294766");
        let w = q["w"].as_u64().unwrap();
        assert!(w >= 21 && w <= 177);
        assert_eq!(q["rows"].as_array().unwrap().len(), w as usize);
        // a QR with no dark modules would be a blank square
        assert!(q["rows"].as_array().unwrap().iter().any(|r| !r.as_array().unwrap().is_empty()));
    }

    #[test]
    fn the_page_carries_no_address_of_its_own() {
        // every request it makes must be relative: the phone reaches this PC and nowhere else
        assert!(!PHONE_PAGE.contains("http://"));
        assert!(!PHONE_PAGE.contains("https://"));
    }
}

#[cfg(test)]
mod qr_shape {
    use super::*;

    /// The runs this sends must rebuild exactly the matrix the encoder produced -- a QR drawn
    /// from a lossy copy of itself is a square that does not scan.
    #[test]
    fn the_runs_rebuild_the_encoder_s_own_matrix() {
        use qrcode::{EcLevel, QrCode};
        let url = "http://172.16.0.2:8731/u/3178053";
        let code = QrCode::with_error_correction_level(url.as_bytes(), EcLevel::M).unwrap();
        let w = code.width();
        let colors = code.to_colors();
        let q = qr_of(url);
        assert_eq!(q["w"].as_u64().unwrap() as usize, w);
        let mut back = vec![false; w * w];
        for (y, runs) in q["rows"].as_array().unwrap().iter().enumerate() {
            for r in runs.as_array().unwrap() {
                let (x, len) = (r[0].as_u64().unwrap() as usize, r[1].as_u64().unwrap() as usize);
                for i in 0..len {
                    back[y * w + x + i] = true;
                }
            }
        }
        for i in 0..w * w {
            assert_eq!(back[i], colors[i] == qrcode::Color::Dark, "module {i} differs");
        }
        // the three finder squares: 7x7 of solid dark edge at the corners, or nothing will scan
        for (cx, cy) in [(0, 0), (w - 7, 0), (0, w - 7)] {
            for i in 0..7 {
                assert!(back[cy * w + cx + i], "finder top edge at {cx},{cy}");
                assert!(back[(cy + 6) * w + cx + i], "finder bottom edge at {cx},{cy}");
            }
        }
    }
}

#[cfg(test)]
mod opening {
    use super::*;

    /// The window hands the app a path and the app opens it, so the app has to be the one that
    /// says no. A path that walks out of the inbox with ".." is still a path out of the inbox.
    #[test]
    fn nothing_outside_the_inbox_can_be_opened() {
        let dir = inbox(Into::Folder);
        std::fs::create_dir_all(&dir).ok();
        let inside = dir.join("ours-test.txt");
        std::fs::write(&inside, b"x").ok();

        let outside = dir.join("..").join("ours-test-outside.txt");
        std::fs::write(&outside, b"x").ok();

        assert!(ours(&inside.to_string_lossy()), "a file the inbox wrote is ours");
        assert!(!ours(&outside.to_string_lossy()), "a file one level up is not, however it is spelled");
        assert!(!ours(&dir.to_string_lossy()), "the folder itself is not a file to open");
        assert!(!ours("C:\\Windows\\System32\\drivers\\etc\\hosts"), "nothing elsewhere on this disk");

        std::fs::remove_file(&inside).ok();
        std::fs::remove_file(&outside).ok();
    }
}

#[cfg(test)]
mod addresses {
    use super::*;

    /// Whatever this machine's adapters look like, nothing routable may come back: the module's
    /// one promise is that the receive port is never opened where the internet can reach it.
    #[test]
    fn every_address_offered_is_one_a_phone_on_the_same_network_could_hold() {
        for (ip, _) in private_ips() {
            assert!(local_ip(ip), "{ip} is not private or link-local");
            assert!(!ip.is_loopback(), "{ip} is loopback -- no phone can reach it");
        }
    }

    /// The default route's address leads the list, because that is the one the QR names.
    #[test]
    fn the_default_route_s_address_comes_first() {
        let all = private_ips();
        if let (Some(first), Some((head, _))) = (wifi_ip(), all.first()) {
            assert_eq!(first, *head);
        }
    }
}
