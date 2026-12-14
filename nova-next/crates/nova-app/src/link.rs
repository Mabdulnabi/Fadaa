// The فضاء Link window and what the island asks of it (the فضاء Link plugin).
//
// The island is a notch: its window is created WS_EX_NOACTIVATE so that touching it never takes
// the keyboard away from whatever the person is working in. A pairing code has to be read and
// confirmed, and a device list has to be worked through, so both live in a window of their own.
// The transport itself is the Link service (nova-services/link.rs); this only carries the
// window's requests to it and the service's state back out.
use std::{cell::RefCell, rc::Rc};

use serde_json::{json, Value};

use crate::{prefs::Kind, App};

/// Whether the فضاء Link plugin is installed and on.
pub fn active(a: &Rc<RefCell<App>>) -> bool {
    let list = a.borrow().plugins.active();
    list.as_array().is_some_and(|l| l.iter().any(|p| p["kind"] == "link"))
}

/// The plugin list changed: the sockets follow the plugin, and Settings hides its page when it
/// goes (prefs/fadaa-link.js watches the plugin list for exactly that).
pub fn plugins_changed(a: &Rc<RefCell<App>>) {
    a.borrow().link.set_active(active(a));
}

/// Everything the window needs when it opens, on top of the live state.
fn data(a: &Rc<RefCell<App>>) -> Value {
    let s = a.borrow();
    let f = s.core.features.get();
    json!({
        "state": s.link.state(),
        "lang": f.get("prefsLang").cloned().unwrap_or(json!("en")),
        "settings": {
            "clipboard": s.core.features.bool("linkClipboard"),
            "images": s.core.features.bool("linkImages"),
            "files": s.core.features.bool("linkFiles"),
        },
    })
}

/// Messages from the window (link/preload.js) and from the island.
pub fn channel(a: &Rc<RefCell<App>>, channel: &str, args: &[Value]) -> Option<Value> {
    let arg0 = args.first().cloned().unwrap_or(Value::Null);
    let link = a.borrow().link.clone();
    let v = match channel {
        "link-data" => data(a),
        "link-state" => link.state(),
        "link-pair" => {
            link.pair_start();
            Value::Null
        }
        "link-pair-cancel" => {
            link.pair_cancel();
            Value::Null
        }
        // the person has read the same six digits off both screens
        "link-pair-confirm" => {
            link.pair_confirm();
            Value::Null
        }
        "link-connect" => {
            if let Some(id) = arg0.as_str() {
                link.connect(id);
            }
            Value::Null
        }
        "link-disconnect" => {
            link.disconnect();
            Value::Null
        }
        "link-unpair" => {
            if let Some(id) = arg0.as_str() {
                link.unpair(id);
            }
            Value::Null
        }
        // "Send what I copied": the island and the window both ask for this, and neither of them
        // is handed the clipboard to read -- the app takes it and puts it on the wire.
        "link-send-clip" => json!(link.send_text(&nova_sys::clip::read_text())),
        "link-send-text" => json!(arg0.as_str().is_some_and(|t| link.send_text(t))),
        // "Send files": the app's own picker, so the page never names a path it was not given
        "link-send-files" => {
            let hwnd = a.borrow().prefs.as_ref().map(|p| p.hwnd);
            match crate::files::pick_many(hwnd, "Send files to your device") {
                Some(paths) => json!(link.send_files(&paths)),
                None => json!(false),
            }
        }
        // files dropped on the window: WebView2 gives the page the paths it dropped
        "link-send-paths" => {
            let paths: Vec<String> = args.first().and_then(Value::as_array).map(|a| a.iter().filter_map(|p| p.as_str().map(str::to_string)).collect()).unwrap_or_default();
            json!(link.send_files(&paths))
        }
        /* A file let go on the window. A dropped file in a web page has no path to give -- that
         * is the browser, and it is the right way round -- so the bytes come across and the app
         * writes them into its own folder before putting them on the wire. The page names the
         * file; the app decides what that name may be and where it may land.
         */
        "link-send-blob" => {
            let name = safe_file_name(arg0.as_str().unwrap_or("file"));
            let data = nova_sign::base64_node(args.get(1).and_then(Value::as_str).unwrap_or(""));
            if data.is_empty() || data.len() > 64 * 1024 * 1024 {
                return Some(json!(false));
            }
            let dir = a.borrow().core.store.file("").join("link-out");
            let _ = std::fs::create_dir_all(&dir);
            let path = dir.join(&name);
            match std::fs::write(&path, &data) {
                Ok(()) => json!(link.send_files(&[path.to_string_lossy().to_string()])),
                Err(_) => json!(false),
            }
        }
        /* Receive from Phone. A phone will never run this app, so it is not asked to: it is
         * given an address on this Wi-Fi and a QR code of it, and the page it lands on is served
         * by this PC. The mode is off until somebody switches it on and closes itself after five
         * minutes, which is the whole of its security made visible on screen.
         *
         * One at a time, whichever tab opened it. Two open ports with two codes on two tabs
         * would be two things to remember to close.
         */
        "receive-state" => a.borrow().receive.state(),
        "receive-start" => {
            let into = if arg0.as_str() == Some("shelf") { nova_services::receive::Into::Shelf } else { nova_services::receive::Into::Folder };
            let r = a.borrow().receive.clone();
            json!(r.start(into))
        }
        "receive-stop" => {
            let r = a.borrow().receive.clone();
            r.stop();
            Value::Null
        }
        /* What has arrived, across every session -- the port closes on a clock, the things that
         * came through it do not. The list is the window's; the files stay in Downloads. */
        "receive-inbox" => a.borrow().receive.inbox(),
        /* The other direction. The QR only ever went one way -- the phone pushed and this PC
         * received -- so a file on the laptop and a phone in the hand had no way across. Now
         * this PC sets things down on the same page and the phone takes what it wants; nothing
         * is pushed at it, and the five minutes still end the whole thing. */
        "receive-offer-clip" => {
            json!(a.borrow().receive.offer_text(&nova_sys::clip::read_text()))
        }
        "receive-offer-files" => {
            let hwnd = a.borrow().prefs.as_ref().map(|p| p.hwnd);
            match crate::files::pick_many(hwnd, "Send files to your phone") {
                Some(paths) => json!(a.borrow().receive.offer_files(&paths)),
                None => json!(false),
            }
        }
        "receive-offer-text" => json!(a.borrow().receive.offer_text(arg0.as_str().unwrap_or(""))),
        /* Downloads, or the File Shelf. The two tabs used to decide this between them, which
         * made it a thing about which tab you happened to open rather than a thing about where
         * you want the file -- and the shelf is the better answer often enough to be worth
         * asking. It changes nothing about the open port: only where the next file is written. */
        "receive-into" => {
            let into = if arg0.as_str() == Some("shelf") { nova_services::receive::Into::Shelf } else { nova_services::receive::Into::Folder };
            a.borrow().receive.set_into(into);
            Value::Null
        }
        "receive-unoffer" => {
            a.borrow().receive.unoffer(arg0.as_str().unwrap_or(""));
            Value::Null
        }
        "receive-open" | "receive-reveal" => {
            let p = arg0.as_str().unwrap_or("").to_string();
            // only a file فضاء Link put there: the page names a path, the app decides
            if nova_services::receive::ours(&p) {
                if channel == "receive-open" {
                    crate::files::open(&p);
                } else {
                    crate::files::reveal(&p);
                }
            }
            Value::Null
        }
        "receive-forget" => {
            a.borrow().receive.forget(arg0.as_str().unwrap_or(""));
            Value::Null
        }
        "receive-clear" => {
            a.borrow().receive.clear_inbox();
            Value::Null
        }
        /* A text that arrived, kept: Mini Note's own store, the same shape its page writes, so
         * the note is simply there the next time that tab is opened. The clipboard already had
         * the text the moment it landed -- this is for the ones worth keeping. */
        "receive-to-note" => {
            let text = arg0.as_str().unwrap_or("").to_string();
            if text.trim().is_empty() {
                return Some(json!(false));
            }
            let app = a.borrow();
            let mut doc = crate::store::get(&app.core.store, "notes", "mini");
            let mut items = doc.get("items").and_then(Value::as_array).cloned().unwrap_or_default();
            let id = format!("n{:x}{:04x}", nova_services::ctx::now_ms() as u64, items.len() % 0x10000);
            items.insert(0, json!({ "id": id, "text": text, "pin": false, "at": nova_services::ctx::now_ms() }));
            items.truncate(200);
            doc = json!({ "v": 1, "items": items });
            json!(crate::store::set(&app.core.store, "notes", "mini", &doc))
        }
        /* فضاء Link had a window of its own and does not any more: three switches sat in
         * Settings while the devices, the pairing code and what had arrived sat somewhere else,
         * so Settings' one button did nothing but send the person out of Settings. It is all one
         * page now, and this opens it. */
        "link-open" => {
            if active(a) {
                crate::prefs::open_kind(Kind::Settings, Some("link".into()));
            }
            Value::Null
        }
        "link-reveal" => {
            if let Some(p) = arg0.as_str() {
                crate::files::reveal(p);
            }
            Value::Null
        }
        _ => return None,
    };
    Some(v)
}

/// The state changed: Settings' Link page shows it too.
pub fn to_window(a: &Rc<RefCell<App>>, state: Value) {
    crate::prefs::send_kind(a, Kind::Settings, "link", state);
}

/// The page names a dropped file; this side decides what that name is allowed to be. No folders,
/// no walking up out of the app's own outbox, nothing a shell would read as something else.
fn safe_file_name(raw: &str) -> String {
    let base = raw.rsplit(['/', '\\']).next().unwrap_or("file");
    let s: String = base.chars().filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*' | '\0')).take(120).collect();
    let s = s.trim().trim_matches('.').trim().to_string();
    if s.is_empty() {
        "file".into()
    } else {
        s
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_dropped_name_cannot_choose_where_it_lands() {
        assert_eq!(super::safe_file_name("../../evil.exe"), "evil.exe");
        assert_eq!(super::safe_file_name("C:\\Windows\\x.dll"), "x.dll");
        assert_eq!(super::safe_file_name(" .. "), "file");
    }
}

/// The clipboard changed on this PC: it goes to the linked device, if that is switched on.
pub fn clipboard_changed(a: &Rc<RefCell<App>>, text: &str) {
    let link = a.borrow().link.clone();
    let text = text.to_string();
    std::thread::spawn(move || link.clipboard_changed(&text));
}
