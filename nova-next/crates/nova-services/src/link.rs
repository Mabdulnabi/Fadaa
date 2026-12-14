//! فضاء Link: text and files between the devices on one local network, and nothing else.
//!
//! What this is *not allowed* to do is the whole design. It speaks only to a device the person
//! has paired by reading six digits off both screens and saying yes on both; it refuses any
//! address that is not private or link-local, so nothing it sends can leave the house; there is
//! no account, no relay and no server anywhere — the two devices find each other by shouting on
//! a local multicast group and then talk straight to each other.
//!
//! The cryptography is deliberately small and ordinary:
//!
//!   * every device has one long-term X25519 key pair, made the first time and kept in link.json;
//!   * pairing runs a Diffie-Hellman and shows both people the same six digits, derived from the
//!     whole transcript (a short authentication string). Somebody in the middle would have run
//!     two different exchanges, so the two screens could not agree; a code read off both and
//!     confirmed on both is what makes the key trusted. Nothing is written down unless both sides
//!     said yes, and a device that was never paired is never spoken to again;
//!   * a session mixes four Diffie-Hellmans — ephemeral×ephemeral, static×ephemeral each way, and
//!     static×static — into one SHA-256. The ephemerals give forward secrecy; the static halves
//!     are the authentication, because only the paired device holds the matching secret;
//!   * after that every frame is ChaCha20-Poly1305, one key per direction, the nonce a counter,
//!     so a frame cannot be replayed, reordered or read.
//!
//! Everything here runs on its own threads. The island's thread never waits on a device that has
//! walked out of Wi-Fi range: the state comes back as a "link" event like any other service's.
use std::{
    collections::HashMap,
    io::{Read, Write},
    net::{IpAddr, Ipv4Addr, Shutdown, SocketAddr, SocketAddrV4, TcpListener, TcpStream, UdpSocket},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc::{self, Sender},
        Arc, Mutex,
    },
    time::Duration,
};

use chacha20poly1305::{
    aead::{Aead, KeyInit},
    ChaCha20Poly1305, Key, Nonce,
};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use x25519_dalek::{PublicKey, StaticSecret};

use crate::ctx::{now_ms, Ctx};

/// The group the devices shout on. Administratively scoped (239.x) with a TTL of 1, so the
/// announcement cannot leave this link even if a router were willing to carry it.
const GROUP: Ipv4Addr = Ipv4Addr::new(239, 137, 212, 9);
const DISCOVERY_PORT: u16 = 48711;
const ANNOUNCE_MS: u64 = 3000;
/// A device not heard from for this long has gone.
const STALE_MS: f64 = 12_000.0;
/// The biggest single encrypted frame on the wire (before its tag).
const FRAME: usize = 64 * 1024;
/// The most this side will take in one transfer. A device on the same Wi-Fi is still somebody
/// else's machine: it does not get to fill this disk.
const MAX_TRANSFER: u64 = 256 * 1024 * 1024;
/// The biggest piece of text: a clipboard, not a book.
const MAX_TEXT: usize = 1024 * 1024;
const FILE: &str = "link.json";
const MAGIC: &[u8; 5] = b"FDLK1";
const INTENT_SESSION: u8 = 0;
const INTENT_PAIR: u8 = 1;
/// How long a pairing code is good for.
const PAIR_MS: f64 = 120_000.0;
const HELLO: usize = 70;

// ---------------------------------------------------------------------------- addresses

/// Private or link-local IPv4 only. Anything routable is refused in both directions: this is a
/// thing for the room you are in, and an address that could be anywhere is not that.
fn local_ip(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    o[0] == 10
        || (o[0] == 172 && (16..=31).contains(&o[1]))
        || (o[0] == 192 && o[1] == 168)
        || (o[0] == 169 && o[1] == 254)
        || o[0] == 127
}

fn local_addr(a: &SocketAddr) -> bool {
    match a.ip() {
        IpAddr::V4(v4) => local_ip(v4),
        IpAddr::V6(_) => false,
    }
}

/// Every private IPv4 this machine has, so the announcement goes out of each of them: a laptop on
/// Wi-Fi in a dock has two, and only one of them is the one the phone is on.
fn local_ips() -> Vec<Ipv4Addr> {
    let mut out = Vec::new();
    // connect() on a UDP socket picks the interface the route table would use; no packet is sent
    for probe in ["192.168.1.1:9", "10.0.0.1:9", "172.16.0.1:9", "169.254.1.1:9"] {
        if let Ok(s) = UdpSocket::bind("0.0.0.0:0") {
            if s.connect(probe).is_ok() {
                if let Ok(SocketAddr::V4(a)) = s.local_addr() {
                    if local_ip(*a.ip()) && !out.contains(a.ip()) {
                        out.push(*a.ip());
                    }
                }
            }
        }
    }
    if !out.contains(&Ipv4Addr::LOCALHOST) {
        out.push(Ipv4Addr::LOCALHOST); // two copies on one machine still find each other
    }
    out
}

/// A UDP socket on the discovery port that does not mind another copy of the app already being
/// there. SO_REUSEADDR has to be set before the bind, which std cannot do on its own.
fn udp_shared(port: u16) -> std::io::Result<UdpSocket> {
    use std::os::windows::io::FromRawSocket;
    use windows::Win32::Networking::WinSock::*;
    unsafe {
        let s = socket(AF_INET.0 as i32, SOCK_DGRAM, IPPROTO_UDP.0).map_err(|_| std::io::Error::last_os_error())?;
        if s == INVALID_SOCKET {
            return Err(std::io::Error::last_os_error());
        }
        let on: i32 = 1;
        let _ = setsockopt(s, SOL_SOCKET as i32, SO_REUSEADDR as i32, Some(&on.to_ne_bytes()));
        let addr = SOCKADDR_IN {
            sin_family: ADDRESS_FAMILY(AF_INET.0),
            sin_port: port.to_be(),
            sin_addr: IN_ADDR { S_un: IN_ADDR_0 { S_addr: 0 } },
            sin_zero: [0; 8],
        };
        if bind(s, &addr as *const _ as *const SOCKADDR, std::mem::size_of::<SOCKADDR_IN>() as i32) == SOCKET_ERROR {
            let e = std::io::Error::last_os_error();
            let _ = closesocket(s);
            return Err(e);
        }
        Ok(UdpSocket::from_raw_socket(s.0 as u64))
    }
}

// ---------------------------------------------------------------------------- keys and frames

fn random32() -> [u8; 32] {
    let mut b = [0u8; 32];
    getrandom::getrandom(&mut b).expect("the system random source");
    b
}

fn b64(bytes: &[u8]) -> String {
    const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for c in bytes.chunks(3) {
        let b = [c[0], *c.get(1).unwrap_or(&0), *c.get(2).unwrap_or(&0)];
        let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | b[2] as u32;
        for i in 0..4 {
            if i <= c.len() {
                out.push(A[((n >> (18 - 6 * i)) & 63) as usize] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}

fn un_b64(s: &str) -> Vec<u8> {
    nova_sign::base64_node(s)
}

fn key32(v: &[u8]) -> Option<[u8; 32]> {
    v.try_into().ok()
}

/// SHA-256 over a label and some length-tagged parts: the one key derivation this module uses.
fn kdf(label: &str, parts: &[&[u8]]) -> [u8; 32] {
    let mut h = Sha256::new();
    h.update(label.as_bytes());
    for p in parts {
        h.update((p.len() as u32).to_be_bytes());
        h.update(p);
    }
    h.finalize().into()
}

/// One direction of a session: a key and its own nonce counter.
struct Lane {
    cipher: ChaCha20Poly1305,
    n: u64,
}

impl Lane {
    fn new(k: [u8; 32]) -> Lane {
        Lane { cipher: ChaCha20Poly1305::new(Key::from_slice(&k)), n: 0 }
    }
    fn nonce(&mut self) -> Nonce {
        let n = self.n;
        self.n += 1;
        let mut b = [0u8; 12];
        b[4..].copy_from_slice(&n.to_be_bytes());
        *Nonce::from_slice(&b)
    }
    fn seal(&mut self, plain: &[u8]) -> Vec<u8> {
        let n = self.nonce();
        self.cipher.encrypt(&n, plain).unwrap_or_default()
    }
    fn open(&mut self, sealed: &[u8]) -> Option<Vec<u8>> {
        let n = self.nonce();
        self.cipher.decrypt(&n, sealed).ok()
    }
}

/// What a finished handshake leaves behind.
struct Session {
    send: Lane,
    recv: Lane,
    /// the six digits both people read off their own screen
    code: String,
    their_static: [u8; 32],
    intent: u8,
}

/// The handshake, from either end. `intent` is what the client asks for; the server passes None
/// and answers with whatever it was asked. `theirs` is the static key we insist on — a session
/// with a device already paired — or None while pairing, when the code does the checking.
fn handshake(sock: &mut TcpStream, me: &StaticSecret, intent: Option<u8>, theirs: Option<[u8; 32]>) -> Option<Session> {
    let client = intent.is_some();
    let my_static = PublicKey::from(me);
    let eph = StaticSecret::from(random32());
    let my_eph = PublicKey::from(&eph);

    let hello = |want: u8| {
        let mut v = Vec::with_capacity(HELLO);
        v.extend_from_slice(MAGIC);
        v.push(want);
        v.extend_from_slice(my_static.as_bytes());
        v.extend_from_slice(my_eph.as_bytes());
        v
    };

    let mut other = [0u8; HELLO];
    let mine;
    if client {
        mine = hello(intent.unwrap());
        sock.write_all(&mine).ok()?;
        sock.read_exact(&mut other).ok()?;
    } else {
        sock.read_exact(&mut other).ok()?;
        if &other[..5] != MAGIC || !matches!(other[5], INTENT_SESSION | INTENT_PAIR) {
            return None;
        }
        mine = hello(other[5]);
        sock.write_all(&mine).ok()?;
    }
    if &other[..5] != MAGIC || (client && other[5] != intent.unwrap()) {
        return None;
    }
    let their_static: [u8; 32] = other[6..38].try_into().ok()?;
    let their_eph: [u8; 32] = other[38..70].try_into().ok()?;
    if their_static == *my_static.as_bytes() {
        return None; // ourselves, through our own announcement
    }
    if theirs.is_some_and(|want| want != their_static) {
        return None;
    }
    // four Diffie-Hellmans: the ephemerals for secrecy, the statics for who this is
    let ee = eph.diffie_hellman(&PublicKey::from(their_eph));
    let se = me.diffie_hellman(&PublicKey::from(their_eph));
    let es = eph.diffie_hellman(&PublicKey::from(their_static));
    let ss = me.diffie_hellman(&PublicKey::from(their_static));
    // in one order whichever end you are: the client's static with the server's ephemeral, then
    // the client's ephemeral with the server's static
    let (first, second) = if client { (&se, &es) } else { (&es, &se) };
    let shared = kdf("fadaa-link-v1", &[ee.as_bytes(), first.as_bytes(), second.as_bytes(), ss.as_bytes()]);

    // the transcript in one fixed order whichever end you are, so both reach the same six digits
    let (a, b) = if client { (&mine[..], &other[..]) } else { (&other[..], &mine[..]) };
    let sas = kdf("fadaa-link-sas", &[&shared, a, b]);
    let code = format!("{:06}", u32::from_be_bytes(sas[..4].try_into().ok()?) % 1_000_000);

    let (ka, kb) = (kdf("fadaa-link-c2s", &[&shared]), kdf("fadaa-link-s2c", &[&shared]));
    let (send, recv) = if client { (ka, kb) } else { (kb, ka) };
    Some(Session { send: Lane::new(send), recv: Lane::new(recv), code, their_static, intent: other[5] })
}

fn put(sock: &mut TcpStream, lane: &mut Lane, plain: &[u8]) -> bool {
    let sealed = lane.seal(plain);
    !sealed.is_empty() && sock.write_all(&(sealed.len() as u32).to_be_bytes()).is_ok() && sock.write_all(&sealed).is_ok()
}

fn get(sock: &mut TcpStream, lane: &mut Lane) -> Option<Vec<u8>> {
    let mut len = [0u8; 4];
    sock.read_exact(&mut len).ok()?;
    let n = u32::from_be_bytes(len) as usize;
    if n == 0 || n > FRAME + 64 {
        return None;
    }
    let mut buf = vec![0u8; n];
    sock.read_exact(&mut buf).ok()?;
    lane.open(&buf)
}

// ---------------------------------------------------------------------------- state

#[derive(Clone)]
struct Peer {
    id: String,
    name: String,
    pk: [u8; 32],
}

struct Seen {
    name: String,
    addr: SocketAddr,
    pk: [u8; 32],
    at: f64,
}

struct Pending {
    id: String,
    name: String,
    code: String,
    /// true once the person on *this* side has said the two codes match
    mine: bool,
    at: f64,
}

struct State {
    secret: StaticSecret,
    id: String,
    name: String,
    port: u16,
    paired: Vec<Peer>,
    seen: HashMap<String, Seen>,
    pairing: bool,
    pending: Option<Pending>,
    /// the device we have a live session with
    live: Option<String>,
    status: &'static str,
    last: Option<Value>,
    note: String,
}

/// What a connection thread is asked to send.
enum Out {
    Text(String),
    File(String),
    Confirm,
    Close,
}

pub struct Link {
    ctx: Ctx,
    st: Mutex<State>,
    tx: Mutex<Option<Sender<Out>>>,
    active: AtomicBool,
    started: AtomicBool,
    /// the clipboard text last put on the wire or taken off it, so the two sides do not echo
    echo: Mutex<String>,
}

fn device_name() -> String {
    std::env::var("COMPUTERNAME").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "This PC".into())
}

fn id_of(pk: &[u8; 32]) -> String {
    Sha256::digest(pk)[..5].iter().map(|b| format!("{b:02x}")).collect()
}

impl Link {
    pub fn new(ctx: Ctx) -> Arc<Link> {
        let saved = ctx.store().load(FILE).unwrap_or(json!({}));
        let secret = saved["secret"].as_str().map(un_b64).and_then(|v| key32(&v)).map(StaticSecret::from).unwrap_or_else(|| StaticSecret::from(random32()));
        let pk = PublicKey::from(&secret);
        let paired: Vec<Peer> = saved["paired"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|p| {
                        let k = key32(&un_b64(p["pk"].as_str()?))?;
                        Some(Peer { id: id_of(&k), name: p["name"].as_str().unwrap_or("Device").chars().take(40).collect(), pk: k })
                    })
                    .collect()
            })
            .unwrap_or_default();
        let st = State {
            secret,
            id: id_of(pk.as_bytes()),
            name: device_name(),
            port: 0,
            paired,
            seen: HashMap::new(),
            pairing: false,
            pending: None,
            live: None,
            status: "off",
            last: None,
            note: String::new(),
        };
        let me = Arc::new(Link { ctx, st: Mutex::new(st), tx: Mutex::new(None), active: AtomicBool::new(false), started: AtomicBool::new(false), echo: Mutex::new(String::new()) });
        me.save();
        me
    }

    fn save(&self) {
        let st = self.st.lock().unwrap();
        let v = json!({
            "secret": b64(st.secret.to_bytes().as_ref()),
            "paired": st.paired.iter().map(|p| json!({ "pk": b64(&p.pk), "name": p.name })).collect::<Vec<_>>(),
        });
        drop(st);
        let _ = self.ctx.store().save(FILE, &v);
    }

    /// Everything the window, the island panel and Settings draw.
    pub fn state(&self) -> Value {
        let st = self.st.lock().unwrap();
        let now = now_ms();
        json!({
            "on": self.active.load(Ordering::Relaxed),
            "me": { "id": st.id, "name": st.name },
            "paired": st.paired.iter().map(|p| json!({
                "id": p.id, "name": p.name,
                "online": st.seen.get(&p.id).is_some_and(|s| now - s.at < STALE_MS),
                "live": st.live.as_deref() == Some(p.id.as_str()),
            })).collect::<Vec<_>>(),
            "found": st.seen.values().filter(|s| now - s.at < STALE_MS && !st.paired.iter().any(|p| p.pk == s.pk))
                .map(|s| json!({ "id": id_of(&s.pk), "name": s.name })).collect::<Vec<_>>(),
            "pairing": st.pairing,
            "pending": st.pending.as_ref().map(|p| json!({ "id": p.id, "name": p.name, "code": p.code, "mine": p.mine })),
            "live": st.live,
            "status": st.status,
            "last": st.last,
            "note": st.note,
        })
    }

    fn changed(&self) {
        self.ctx.send("link", self.state());
    }

    fn set_status(&self, s: &'static str) {
        self.st.lock().unwrap().status = s;
        self.changed();
    }

    fn note(&self, msg: &str) {
        self.st.lock().unwrap().note = msg.to_string();
        self.changed();
    }

    /// The plugin is installed and on (the app sets this from the plugin list).
    pub fn set_active(self: &Arc<Self>, on: bool) {
        if self.active.swap(on, Ordering::Relaxed) == on {
            return;
        }
        if on {
            self.start();
        } else {
            self.disconnect();
            let mut st = self.st.lock().unwrap();
            st.seen.clear();
            st.pairing = false;
            st.pending = None;
            drop(st);
            self.set_status("off");
        }
        self.changed();
    }

    /// The listener and the two discovery threads, started the first time the plugin is on. After
    /// that they look at `active` and go quiet when it is off.
    fn start(self: &Arc<Self>) {
        if self.started.swap(true, Ordering::Relaxed) {
            self.set_status("idle");
            return;
        }
        let listener = match TcpListener::bind((Ipv4Addr::UNSPECIFIED, 0)) {
            Ok(l) => l,
            Err(e) => {
                nova_core::log::info(&format!("[link] no port: {e}"));
                self.started.store(false, Ordering::Relaxed);
                return;
            }
        };
        let port = listener.local_addr().map(|a| a.port()).unwrap_or(0);
        self.st.lock().unwrap().port = port;
        nova_core::log::info(&format!("[link] listening on {port}"));

        let me = self.clone();
        std::thread::spawn(move || {
            for s in listener.incoming().flatten() {
                // a connection from off the local network is not ours to take
                let ok = me.active.load(Ordering::Relaxed) && s.peer_addr().as_ref().is_ok_and(local_addr);
                if !ok {
                    let _ = s.shutdown(Shutdown::Both);
                    continue;
                }
                let me2 = me.clone();
                std::thread::spawn(move || me2.serve(s, None));
            }
        });

        let me = self.clone();
        std::thread::spawn(move || me.announce());
        let me = self.clone();
        std::thread::spawn(move || me.listen_announcements());
        self.set_status("idle");
    }

    // ------------------------------------------------------------------ discovery

    fn announce(self: Arc<Self>) {
        loop {
            if self.active.load(Ordering::Relaxed) {
                let msg = {
                    let st = self.st.lock().unwrap();
                    json!({ "v": 1, "id": st.id, "name": st.name, "port": st.port, "pk": b64(PublicKey::from(&st.secret).as_bytes()) }).to_string()
                };
                // one socket bound to each of this machine's own addresses, so the announcement
                // leaves by every interface rather than only the one the route table prefers
                for ip in local_ips() {
                    let Ok(sock) = UdpSocket::bind(SocketAddrV4::new(ip, 0)) else { continue };
                    let _ = sock.set_multicast_ttl_v4(1); // never past this link
                    let _ = sock.set_multicast_loop_v4(true);
                    let _ = sock.send_to(msg.as_bytes(), SocketAddrV4::new(GROUP, DISCOVERY_PORT));
                }
                self.sweep();
            }
            std::thread::sleep(Duration::from_millis(ANNOUNCE_MS));
        }
    }

    fn listen_announcements(self: Arc<Self>) {
        let sock = match udp_shared(DISCOVERY_PORT) {
            Ok(s) => s,
            Err(e) => {
                nova_core::log::info(&format!("[link] no discovery socket: {e}"));
                return;
            }
        };
        for ip in local_ips() {
            let _ = sock.join_multicast_v4(&GROUP, &ip);
        }
        let _ = sock.set_read_timeout(Some(Duration::from_millis(2000)));
        let mut buf = [0u8; 2048];
        loop {
            let Ok((n, from)) = sock.recv_from(&mut buf) else { continue };
            if !self.active.load(Ordering::Relaxed) || !local_addr(&from) {
                continue;
            }
            let Ok(v) = serde_json::from_slice::<Value>(&buf[..n]) else { continue };
            let (Some(name), Some(port), Some(pk)) = (v["name"].as_str(), v["port"].as_u64(), v["pk"].as_str().map(un_b64).and_then(|b| key32(&b))) else { continue };
            if port == 0 || port > 65535 {
                continue;
            }
            let id = id_of(&pk);
            let mut st = self.st.lock().unwrap();
            if id == st.id {
                continue; // our own announcement, come back to us
            }
            let addr = SocketAddr::new(from.ip(), port as u16);
            let fresh = !st.seen.contains_key(&id);
            st.seen.insert(id.clone(), Seen { name: name.chars().take(40).collect(), addr, pk, at: now_ms() });
            let relink = st.live.is_none() && st.paired.iter().any(|p| p.id == id);
            let pair_now = st.pairing && st.pending.is_none() && !st.paired.iter().any(|p| p.pk == pk);
            drop(st);
            if fresh {
                self.changed();
            }
            // a paired device back on this Wi-Fi: link again by ourselves
            if relink {
                let (me, id) = (self.clone(), id.clone());
                std::thread::spawn(move || me.connect(&id));
            } else if pair_now && fresh {
                let (me, id) = (self.clone(), id.clone());
                std::thread::spawn(move || me.pair_with(&id));
            }
        }
    }

    fn sweep(&self) {
        let now = now_ms();
        let mut st = self.st.lock().unwrap();
        let before = st.seen.len();
        st.seen.retain(|_, s| now - s.at < STALE_MS);
        let mut changed = before != st.seen.len();
        if st.pending.as_ref().is_some_and(|p| now - p.at > PAIR_MS) {
            st.pending = None;
            st.pairing = false;
            changed = true;
        }
        drop(st);
        if changed {
            self.changed();
        }
    }

    // ------------------------------------------------------------------ what the window asks for

    /// Start looking: for the next two minutes this side will take a pairing handshake, and will
    /// offer one to anything on the network it has not paired with.
    pub fn pair_start(self: &Arc<Self>) {
        let ids: Vec<String> = {
            let mut st = self.st.lock().unwrap();
            st.pairing = true;
            st.pending = None;
            st.note.clear();
            st.seen.iter().filter(|(_, s)| !st.paired.iter().any(|p| p.pk == s.pk)).map(|(id, _)| id.clone()).collect()
        };
        self.set_status("pairing");
        for id in ids {
            let me = self.clone();
            std::thread::spawn(move || me.pair_with(&id));
        }
    }

    pub fn pair_cancel(&self) {
        if let Some(tx) = self.tx.lock().unwrap().as_ref() {
            let _ = tx.send(Out::Close);
        }
        let mut st = self.st.lock().unwrap();
        st.pairing = false;
        st.pending = None;
        drop(st);
        self.set_status("idle");
    }

    /// The person says the two screens show the same digits. Only then does the key get kept, and
    /// only once the other side has said so too.
    pub fn pair_confirm(&self) {
        {
            let mut st = self.st.lock().unwrap();
            match st.pending.as_mut() {
                Some(p) => p.mine = true,
                None => return,
            }
        }
        if let Some(tx) = self.tx.lock().unwrap().as_ref() {
            let _ = tx.send(Out::Confirm);
        }
        self.changed();
    }

    pub fn unpair(self: &Arc<Self>, id: &str) {
        self.disconnect();
        self.st.lock().unwrap().paired.retain(|p| p.id != id);
        self.save();
        self.set_status("idle");
    }

    pub fn disconnect(&self) {
        if let Some(tx) = self.tx.lock().unwrap().take() {
            let _ = tx.send(Out::Close);
        }
        self.st.lock().unwrap().live = None;
        self.changed();
    }

    /// Link to a paired device that is on the network now. Returns at once: the connecting is
    /// done on a thread of its own, because a device that has gone must not hold anything up.
    pub fn connect(self: &Arc<Self>, id: &str) {
        let (addr, pk) = {
            let st = self.st.lock().unwrap();
            if st.live.is_some() {
                return;
            }
            let Some(peer) = st.paired.iter().find(|p| p.id == id).cloned() else { return };
            match st.seen.get(&peer.id) {
                Some(s) => (s.addr, peer.pk),
                None => {
                    drop(st);
                    self.note("That device isn't on this Wi-Fi right now");
                    return;
                }
            }
        };
        self.set_status("connecting");
        let me = self.clone();
        std::thread::spawn(move || match TcpStream::connect_timeout(&addr, Duration::from_secs(6)) {
            Ok(s) => me.serve(s, Some((INTENT_SESSION, Some(pk)))),
            Err(_) => {
                me.set_status("idle");
                me.note("That device isn't answering");
            }
        });
    }

    fn pair_with(self: &Arc<Self>, id: &str) {
        let addr = match self.st.lock().unwrap().seen.get(id) {
            Some(s) => s.addr,
            None => return,
        };
        if let Ok(s) = TcpStream::connect_timeout(&addr, Duration::from_secs(6)) {
            self.clone().serve(s, Some((INTENT_PAIR, None)));
        }
    }

    /// Put text on the wire: what the person copied, or a line sent from the window.
    pub fn send_text(&self, text: &str) -> bool {
        if text.is_empty() || text.len() > MAX_TEXT {
            return false;
        }
        match self.tx.lock().unwrap().as_ref() {
            Some(tx) => tx.send(Out::Text(text.to_string())).is_ok(),
            None => false,
        }
    }

    /// The local clipboard changed: send it, if the person asked for that and it is not the very
    /// thing that just came off the wire.
    pub fn clipboard_changed(&self, text: &str) {
        if !self.active.load(Ordering::Relaxed) || !self.ctx.on("linkClipboard") || text.is_empty() {
            return;
        }
        {
            let mut echo = self.echo.lock().unwrap();
            if *echo == text {
                return;
            }
            *echo = text.to_string();
        }
        self.send_text(text);
    }

    pub fn send_files(&self, paths: &[String]) -> bool {
        let Some(tx) = self.tx.lock().unwrap().as_ref().cloned() else { return false };
        let mut any = false;
        for p in paths.iter().take(20) {
            any |= tx.send(Out::File(p.clone())).is_ok();
        }
        any
    }

    // ------------------------------------------------------------------ the connection itself

    /// One connection, from either end. `start` is set when this side dialled: what it is asking
    /// for, and the static key it insists on.
    fn serve(self: Arc<Self>, mut sock: TcpStream, start: Option<(u8, Option<[u8; 32]>)>) {
        let _ = sock.set_nodelay(true);
        let _ = sock.set_read_timeout(Some(Duration::from_secs(30)));
        let secret = self.st.lock().unwrap().secret.clone();
        let Some(s) = handshake(&mut sock, &secret, start.map(|x| x.0), start.and_then(|x| x.1)) else {
            let _ = sock.shutdown(Shutdown::Both);
            if start.is_some() {
                self.set_status("idle");
            }
            return;
        };
        let _ = sock.set_read_timeout(None);
        if s.intent == INTENT_PAIR {
            self.pair_session(sock, s);
            return;
        }
        // a session is only ever with a device this person paired. Pairing is the other path, and
        // the only one that can ever add a key.
        let peer = self.st.lock().unwrap().paired.iter().find(|p| p.pk == s.their_static).cloned();
        let Some(peer) = peer else {
            let _ = sock.shutdown(Shutdown::Both);
            return;
        };
        self.session(sock, s, peer);
    }

    fn session(self: Arc<Self>, mut sock: TcpStream, s: Session, peer: Peer) {
        {
            let mut st = self.st.lock().unwrap();
            if st.live.is_some() {
                let _ = sock.shutdown(Shutdown::Both);
                return;
            }
            st.live = Some(peer.id.clone());
            st.status = "on";
            st.note.clear();
        }
        self.changed();
        nova_core::log::info("[link] linked");

        let Session { mut send, mut recv, .. } = s;
        let (tx, rx) = mpsc::channel::<Out>();
        *self.tx.lock().unwrap() = Some(tx);
        let Ok(mut reader) = sock.try_clone() else { return };
        let me = self.clone();
        std::thread::spawn(move || {
            while let Some(msg) = get(&mut reader, &mut recv) {
                me.took(&msg, &mut reader, &mut recv);
            }
            let _ = reader.shutdown(Shutdown::Both);
            me.disconnect();
            me.set_status("idle");
        });

        while let Ok(o) = rx.recv() {
            let ok = match o {
                Out::Text(t) => put(&mut sock, &mut send, json!({ "t": "text", "text": t }).to_string().as_bytes()),
                Out::File(p) => self.put_file(&mut sock, &mut send, &p),
                Out::Confirm => true,
                Out::Close => break,
            };
            if !ok {
                break;
            }
        }
        let _ = sock.shutdown(Shutdown::Both);
    }

    /// The pairing half: both ends show the same code, both people say yes, and only then is the
    /// key written down. One "no", one timeout, one closed socket and nothing is kept.
    fn pair_session(self: Arc<Self>, mut sock: TcpStream, s: Session) {
        let their_static = s.their_static;
        let name = {
            let st = self.st.lock().unwrap();
            st.seen.values().find(|x| x.pk == their_static).map(|x| x.name.clone()).unwrap_or_else(|| "Device".into())
        };
        {
            let mut st = self.st.lock().unwrap();
            if !st.pairing || st.pending.is_some() {
                let _ = sock.shutdown(Shutdown::Both);
                return; // this side never asked to pair: nothing happens at all
            }
            st.pending = Some(Pending { id: id_of(&their_static), name: name.clone(), code: s.code.clone(), mine: false, at: now_ms() });
            st.status = "pairing";
        }
        self.changed();

        let Session { mut send, mut recv, .. } = s;
        let (tx, rx) = mpsc::channel::<Out>();
        *self.tx.lock().unwrap() = Some(tx);
        let Ok(mut reader) = sock.try_clone() else { return };
        let (ack_tx, ack_rx) = mpsc::channel::<bool>();
        std::thread::spawn(move || {
            let _ = ack_tx.send(get(&mut reader, &mut recv).is_some_and(|m| m == b"yes"));
        });

        let (mut said, mut theirs) = (false, false);
        let deadline = now_ms() + PAIR_MS;
        let mut gave_up = false;
        while !(said && theirs) {
            if now_ms() > deadline {
                gave_up = true;
                break;
            }
            match rx.recv_timeout(Duration::from_millis(200)) {
                Ok(Out::Confirm) if !said => said = put(&mut sock, &mut send, b"yes"),
                Ok(Out::Close) => {
                    gave_up = true;
                    break;
                }
                _ => {}
            }
            if let Ok(ok) = ack_rx.try_recv() {
                theirs = ok;
                if !ok {
                    gave_up = true;
                    break;
                }
            }
        }
        let _ = sock.shutdown(Shutdown::Both);
        *self.tx.lock().unwrap() = None;

        if said && theirs && !gave_up {
            let id = id_of(&their_static);
            {
                let mut st = self.st.lock().unwrap();
                st.paired.retain(|p| p.pk != their_static);
                st.paired.push(Peer { id: id.clone(), name, pk: their_static });
                st.pending = None;
                st.pairing = false;
                st.note.clear();
            }
            self.save();
            nova_core::log::info("[link] a device was paired");
            self.set_status("idle");
            let me = self.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(500));
                me.connect(&id);
            });
        } else {
            let mut st = self.st.lock().unwrap();
            st.pending = None;
            st.pairing = false;
            drop(st);
            self.set_status("idle");
        }
    }

    /// One thing off the wire: a line of text, or a file in frames after its header.
    fn took(&self, msg: &[u8], reader: &mut TcpStream, recv: &mut Lane) {
        let Ok(v) = serde_json::from_slice::<Value>(msg) else { return };
        match v["t"].as_str() {
            Some("text") => {
                let t = v["text"].as_str().unwrap_or("");
                if t.is_empty() || t.len() > MAX_TEXT {
                    return;
                }
                if self.ctx.on("linkClipboard") {
                    *self.echo.lock().unwrap() = t.to_string();
                    nova_sys::clip::write_text(t);
                }
                self.st.lock().unwrap().last = Some(json!({ "kind": "text", "text": t.chars().take(400).collect::<String>(), "at": now_ms() }));
                self.changed();
            }
            Some("file") => {
                let n = v["n"].as_u64().unwrap_or(0);
                let name = safe_name(v["name"].as_str().unwrap_or("file"));
                let keep = n > 0 && n <= MAX_TRANSFER && self.ctx.on("linkFiles");
                let dir = inbox();
                let path = free_path(&dir, &name);
                let mut file = if keep {
                    let _ = std::fs::create_dir_all(&dir);
                    std::fs::File::create(&path).ok()
                } else {
                    None
                };
                // whether it is kept or not, the bytes come off the wire, or the stream is lost
                let mut left = n;
                while left > 0 {
                    let Some(chunk) = get(reader, recv) else { return };
                    if let Some(f) = file.as_mut() {
                        if f.write_all(&chunk).is_err() {
                            return;
                        }
                    }
                    left = left.saturating_sub(chunk.len() as u64);
                }
                if file.is_some() {
                    self.st.lock().unwrap().last = Some(json!({ "kind": "file", "text": name, "path": path.to_string_lossy(), "bytes": n, "at": now_ms() }));
                    self.changed();
                }
            }
            _ => {}
        }
    }

    fn put_file(&self, sock: &mut TcpStream, send: &mut Lane, path: &str) -> bool {
        let Ok(meta) = std::fs::metadata(path) else { return true };
        if !meta.is_file() || meta.len() == 0 || meta.len() > MAX_TRANSFER {
            self.note("That file can't be sent");
            return true;
        }
        let name = std::path::Path::new(path).file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "file".into());
        if !put(sock, send, json!({ "t": "file", "name": name, "n": meta.len() }).to_string().as_bytes()) {
            return false;
        }
        let Ok(mut f) = std::fs::File::open(path) else { return false };
        let mut buf = vec![0u8; FRAME];
        loop {
            match f.read(&mut buf) {
                Ok(0) => return true,
                Ok(n) => {
                    if !put(sock, send, &buf[..n]) {
                        return false;
                    }
                }
                Err(_) => return false,
            }
        }
    }
}

/// Where a file from another device lands: one named folder in Downloads. Never anywhere the
/// person did not expect, and never over something already there.
fn inbox() -> std::path::PathBuf {
    let home = std::env::var("USERPROFILE").unwrap_or_else(|_| ".".into());
    std::path::Path::new(&home).join("Downloads").join("Fadaa Link")
}

/// The sender names the file; this side decides what that name is allowed to be. No folders, no
/// walking up out of the inbox, no device names.
fn safe_name(raw: &str) -> String {
    let base = raw.rsplit(['/', '\\']).next().unwrap_or("file");
    let cleaned: String = base.chars().filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*' | '\0')).take(120).collect();
    let cleaned = cleaned.trim().trim_matches('.').trim().to_string();
    const BAD: &[&str] = &["CON", "PRN", "AUX", "NUL", "COM1", "COM2", "LPT1", "LPT2"];
    let stem = cleaned.split('.').next().unwrap_or("").to_uppercase();
    if cleaned.is_empty() || BAD.contains(&stem.as_str()) {
        "file".into()
    } else {
        cleaned
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_local_network_is_spoken_to() {
        assert!(local_ip(Ipv4Addr::new(192, 168, 1, 40)));
        assert!(local_ip(Ipv4Addr::new(10, 3, 2, 1)));
        assert!(local_ip(Ipv4Addr::new(172, 20, 0, 5)));
        assert!(local_ip(Ipv4Addr::new(169, 254, 7, 7)));
        // anything routable is not ours
        assert!(!local_ip(Ipv4Addr::new(8, 8, 8, 8)));
        assert!(!local_ip(Ipv4Addr::new(172, 32, 0, 1)));
        assert!(!local_ip(Ipv4Addr::new(93, 184, 216, 34)));
    }

    #[test]
    fn a_sent_name_cannot_choose_where_it_lands() {
        assert_eq!(safe_name("../../Windows/System32/evil.dll"), "evil.dll");
        assert_eq!(safe_name("C:\\Users\\me\\notes.txt"), "notes.txt");
        assert_eq!(safe_name("  ..  "), "file");
        assert_eq!(safe_name("a:b|c?.png"), "abc.png");
        assert_eq!(safe_name("NUL.txt"), "file");
    }

    fn pair_of_ends(want: Option<[u8; 32]>, insist: Option<[u8; 32]>) -> (Option<Session>, Option<Session>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap();
        let server = StaticSecret::from(random32());
        let client = StaticSecret::from(random32());
        let h = std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            handshake(&mut s, &server, None, want)
        });
        let mut c = TcpStream::connect(addr).unwrap();
        let a = handshake(&mut c, &client, Some(INTENT_SESSION), insist);
        (a, h.join().unwrap())
    }

    #[test]
    fn the_two_ends_reach_the_same_keys_and_the_same_six_digits() {
        let (a, b) = pair_of_ends(None, None);
        let (a, b) = (a.unwrap(), b.unwrap());
        assert_eq!(a.code, b.code);
        assert_eq!(a.code.len(), 6);
        assert_eq!(a.intent, INTENT_SESSION);
        // and what one seals the other opens
        let (mut sa, mut rb) = (a.send, b.recv);
        assert_eq!(rb.open(&sa.seal(b"hello")).unwrap(), b"hello");
    }

    #[test]
    fn a_static_key_we_did_not_pair_with_is_refused() {
        let stranger = *PublicKey::from(&StaticSecret::from(random32())).as_bytes();
        let (_, b) = pair_of_ends(Some(stranger), None);
        assert!(b.is_none(), "the server must refuse a static key it did not pair with");
    }

    #[test]
    fn a_frame_is_sealed_and_opens_exactly_once() {
        let k = kdf("t", &[b"x"]);
        let (mut a, mut b) = (Lane::new(k), Lane::new(k));
        let sealed = a.seal(b"hello");
        assert_ne!(&sealed[..5], b"hello");
        assert_eq!(b.open(&sealed).unwrap(), b"hello");
        // the counter has moved on: the same bytes again are not taken
        assert!(b.open(&sealed).is_none());
    }

    #[test]
    fn base64_goes_round() {
        let k = random32();
        assert_eq!(un_b64(&b64(&k)), k.to_vec());
    }
}
