//! The URL of the browser tab playing a video (YtUrl.cs, `nova-helper yturl <process> <title>`),
//! for the mini player. Returns {"url":"...","how":"..."}.
//!   1) reads the address bar of each browser window (windows whose title matches first)
//!   2) if the playing tab isn't the active one, briefly selects it, reads the URL, then switches
//!      back to the tab that was active
//! Runs on its own single-threaded apartment, as UI Automation wants.
use std::{collections::HashSet, time::Duration};

use windows::{
    core::BSTR,
    Win32::{
        Foundation::CloseHandle,
        System::{
            Com::{CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED},
            Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS},
            Variant::VARIANT,
        },
        UI::Accessibility::*,
    },
};

fn is_video(u: &str) -> bool {
    let l = u.to_lowercase();
    ["youtube.com/watch", "youtube.com/shorts/", "youtube.com/live/", "youtube.com/embed/", "youtu.be/"].iter().any(|p| l.contains(p))
}

/// Whitespace runs to one space, trimmed, lower case.
fn norm(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

fn json(url: &str, how: &str) -> String {
    format!("{{\"url\":\"{}\",\"how\":\"{how}\"}}", url.replace('\\', "\\\\").replace('"', "\\\""))
}

fn pids_of(proc: &str) -> HashSet<u32> {
    let mut out = HashSet::new();
    let want = proc.to_lowercase();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return out };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut ok = Process32FirstW(snap, &mut e).is_ok();
        while ok {
            let len = e.szExeFile.iter().position(|c| *c == 0).unwrap_or(e.szExeFile.len());
            let name = String::from_utf16_lossy(&e.szExeFile[..len]).to_lowercase();
            if name.strip_suffix(".exe").unwrap_or(&name) == want {
                out.insert(e.th32ProcessID);
            }
            ok = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(windows::Win32::Foundation::HANDLE(snap.0));
    }
    out
}

struct Uia {
    a: IUIAutomation,
}

impl Uia {
    fn cond_type(&self, t: UIA_CONTROLTYPE_ID) -> Option<IUIAutomationCondition> {
        unsafe { self.a.CreatePropertyCondition(UIA_ControlTypePropertyId, &VARIANT::from(t.0)).ok() }
    }
    fn url_of(&self, w: &IUIAutomationElement) -> String {
        unsafe {
            let Some(c) = self.cond_type(UIA_EditControlTypeId) else { return String::new() };
            w.FindFirst(TreeScope_Descendants, &c)
                .and_then(|e| e.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId))
                .and_then(|p| p.CurrentValue())
                .map(|b| b.to_string())
                .unwrap_or_default()
        }
    }
    fn all(&self, w: &IUIAutomationElement, scope: TreeScope, c: &IUIAutomationCondition) -> Vec<IUIAutomationElement> {
        unsafe {
            let Ok(arr) = w.FindAll(scope, c) else { return vec![] };
            (0..arr.Length().unwrap_or(0)).filter_map(|i| arr.GetElement(i).ok()).collect()
        }
    }
}

fn name(e: &IUIAutomationElement) -> String {
    unsafe { e.CurrentName().map(|b: BSTR| b.to_string()).unwrap_or_default() }
}

fn selected(tab: &IUIAutomationElement) -> bool {
    unsafe { tab.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(UIA_SelectionItemPatternId).and_then(|p| p.CurrentIsSelected()).map(|b| b.as_bool()).unwrap_or(false) }
}

fn find(proc: &str, title: &str) -> String {
    let want = norm(title);
    let pids = pids_of(proc);
    if pids.is_empty() {
        return json("", "no-browser");
    }
    let Ok(a) = (unsafe { CoCreateInstance::<_, IUIAutomation>(&CUIAutomation, None, CLSCTX_INPROC_SERVER) }) else { return json("", "not-found") };
    let u = Uia { a };
    let Ok(root) = (unsafe { u.a.GetRootElement() }) else { return json("", "not-found") };
    let Ok(cls) = (unsafe { u.a.CreatePropertyCondition(UIA_ClassNamePropertyId, &VARIANT::from(BSTR::from("Chrome_WidgetWin_1"))) }) else { return json("", "not-found") };
    let mut windows: Vec<(IUIAutomationElement, String)> = u
        .all(&root, TreeScope_Children, &cls)
        .into_iter()
        .filter(|w| unsafe { w.CurrentProcessId() }.is_ok_and(|p| pids.contains(&(p as u32))))
        .map(|w| {
            let n = name(&w);
            (w, n)
        })
        .filter(|(_, n)| !n.is_empty())
        .collect();
    // windows whose title contains the video title first (a stable sort, like OrderBy)
    windows.sort_by_key(|(_, n)| if !want.is_empty() && norm(n).contains(&want) { 0 } else { 1 });

    for (w, n) in &windows {
        let url = u.url_of(w);
        if is_video(&url) && (want.is_empty() || norm(n).contains(&want) || windows.len() == 1) {
            return json(&url, "address-bar");
        }
    }
    // not the active tab: select it, read, restore
    if !want.is_empty() {
        let Some(tab_cond) = u.cond_type(UIA_TabItemControlTypeId) else { return json("", "not-found") };
        for (w, _) in &windows {
            let tabs = u.all(w, TreeScope_Descendants, &tab_cond);
            let Some(target) = tabs.iter().find(|t| norm(&name(t)).contains(&want)) else { continue };
            let prev = tabs.iter().find(|t| selected(t));
            let select = |t: &IUIAutomationElement| unsafe { t.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(UIA_SelectionItemPatternId).and_then(|p| p.Select()) };
            if select(target).is_err() {
                continue;
            }
            std::thread::sleep(Duration::from_millis(250));
            let url = u.url_of(w);
            if let Some(prev) = prev {
                let same = unsafe { u.a.CompareElements(prev, target) }.map(|b| b.as_bool()).unwrap_or(false);
                if !same {
                    let _ = select(prev);
                }
            }
            if is_video(&url) {
                return json(&url, "tab");
            }
        }
    }
    // last resort: any window showing a video
    for (w, _) in &windows {
        let url = u.url_of(w);
        if is_video(&url) {
            return json(&url, "any");
        }
    }
    json("", "not-found")
}

/// Display names for sites whose own spelling a machine would not arrive at: "Soundcloud" and
/// "Youtube" are wrong, and open.spotify.com is just "Spotify". Everything not on this list is
/// still named -- from its own domain -- so a site nobody thought of still comes out right.
const SITE_NAMES: &[(&str, &str)] = &[
    ("youtube.com", "YouTube"),
    ("music.youtube.com", "YouTube Music"),
    ("soundcloud.com", "SoundCloud"),
    ("spotify.com", "Spotify"),
    ("anghami.com", "Anghami"),
    ("deezer.com", "Deezer"),
    ("music.apple.com", "Apple Music"),
    ("tidal.com", "TIDAL"),
    ("bandcamp.com", "Bandcamp"),
    ("mixcloud.com", "Mixcloud"),
    ("audiomack.com", "Audiomack"),
    ("twitch.tv", "Twitch"),
    ("vimeo.com", "Vimeo"),
    ("netflix.com", "Netflix"),
    ("shahid.mbc.net", "Shahid"),
    ("primevideo.com", "Prime Video"),
    ("dailymotion.com", "Dailymotion"),
];

fn jstr(x: &str) -> String {
    x.replace('\\', "\\\\").replace('"', "\\\"")
}

/// The host out of whatever the address bar is showing: it may be a full URL, may be just
/// "open.spotify.com/track/..", and may be something the person is halfway through typing.
fn host_of(bar: &str) -> String {
    let t = bar.trim();
    if t.is_empty() || t.contains(char::is_whitespace) {
        return String::new();
    }
    let t = t.split_once("://").map(|(_, r)| r).unwrap_or(t);
    // no credentials, no port, no path, and it has to look like a name
    let t = t.split('/').next().unwrap_or("");
    if t.contains('@') {
        return String::new();
    }
    let t = t.split(':').next().unwrap_or("").trim_end_matches('.').to_lowercase();
    let ok = t.contains('.')
        && t.len() <= 253
        && t.split('.').all(|l| !l.is_empty() && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'));
    if ok { t } else { String::new() }
}

/// What to call a site, given its host. The list above where it has an entry -- longest match,
/// so music.youtube.com beats youtube.com -- and otherwise the domain's own name with a capital
/// on it: "anghami.com" -> "Anghami". Any site at all gets a name this way.
fn name_of(host: &str) -> String {
    let mut best = "";
    let mut best_len = 0;
    for (suffix, name) in SITE_NAMES {
        let hit = host == *suffix || host.ends_with(&format!(".{suffix}"));
        if hit && suffix.len() > best_len {
            best = name;
            best_len = suffix.len();
        }
    }
    if !best.is_empty() {
        return best.to_string();
    }
    let bare = host.strip_prefix("www.").unwrap_or(host);
    let labels: Vec<&str> = bare.split('.').collect();
    // the name before the suffix: "listen.tidal.com" -> "tidal", "bbc.co.uk" -> "bbc"
    let i = if labels.len() >= 3 && labels[labels.len() - 2].len() <= 3 { labels.len() - 3 } else { labels.len().saturating_sub(2) };
    let word = labels.get(i).copied().unwrap_or(bare);
    let mut c = word.chars();
    match c.next() {
        Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
        None => String::new(),
    }
}

/// A host to try for a site we only know by name. The list above, read backwards, and failing
/// that the name itself as a .com -- a guess, but a cheap one: the favicon either comes back or
/// it does not, and nothing else depends on it.
fn host_for(name: &str) -> String {
    for (suffix, known) in SITE_NAMES {
        if known.eq_ignore_ascii_case(name) {
            return (*suffix).to_string();
        }
    }
    let bare: String = name.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_lowercase();
    if bare.is_empty() { String::new() } else { format!("{bare}.com") }
}

/// The page's own title, with the browser's notes taken off the end.
///
/// Edge and Chrome append their own remarks to a tab's accessible name, separated the same way
/// the page's title might be: "- Audio playing", "- Pinned", "- Sleeping", "- Memory usage -
/// 509 MB". They are the browser talking, not the page, and they have to come off before the
/// end of the name can be read as the site's.
fn tab_title(raw: &str) -> String {
    let parts: Vec<&str> = raw.split(" - ").collect();
    let mut end = parts.len();
    while end > 1 {
        let p = parts[end - 1].trim().to_lowercase();
        let note = p == "audio playing"
            || p == "audio muted"
            || p == "pinned"
            || p == "sleeping"
            || p == "memory usage"
            || p == "high memory usage"
            || p.ends_with(" mb")
            || p.ends_with(" gb")
            || p.ends_with(" kb");
        if !note {
            break;
        }
        end -= 1;
    }
    parts[..end].join(" - ").trim().to_string()
}

/// The site a page names at the end of its own title: "<video> - YouTube", "<track> | Spotify".
///
/// Taken only when it reads like a name rather than more of the title -- a couple of words, no
/// longer than a brand is. A page that does not name itself (Spotify's web player titles its
/// tab "song - artist") gives nothing here, and the address bar is the only way to know.
fn site_in_title(title: &str) -> String {
    let tail = title
        .rsplit_once(" | ")
        .or_else(|| title.rsplit_once(" - "))
        .or_else(|| title.rsplit_once(" \u{2013} "))
        .map(|(_, t)| t.trim())
        .unwrap_or("");
    let words = tail.split_whitespace().count();
    let fits = !tail.is_empty()
        && tail.chars().count() <= 24
        && words >= 1
        && words <= 2
        && tail.chars().any(|c| c.is_alphabetic());
    if fits { tail.to_string() } else { String::new() }
}

/// Edge and Chrome hang their own notes on the end of a tab's accessible name: "- Audio
/// playing", "- Pinned", "- Sleeping", "- Memory usage - 509 MB". Useful for finding the tab
/// that is making the sound; not part of the page's title.
fn plays_audio(tab_name: &str) -> bool {
    let n = tab_name.to_lowercase();
    n.contains("audio playing") || n.contains("audio muted")
}

/// {"name","host"} for the site the browser is playing from, {} when it cannot be told.
///
/// The browser is asked which of its tabs is making the sound -- it marks that one, and that is
/// a straight answer where matching titles is guesswork. Then, if that tab is the one in front,
/// its address is read off the address bar, and the host is the site. Spotify's web player
/// titles its tab "song - artist" and never names itself, so the title could not have told us;
/// the address always can.
///
/// Read only. yt_url below will select a tab to get at its address; nothing here does -- a label
/// is not worth moving somebody off the page they are looking at. So a tab playing in the
/// background has no address to read, and this says nothing rather than guessing.
fn site_find(proc: &str, title: &str) -> String {
    let pids = pids_of(proc);
    if pids.is_empty() {
        return "{}".into();
    }
    let Ok(a) = (unsafe { CoCreateInstance::<_, IUIAutomation>(&CUIAutomation, None, CLSCTX_INPROC_SERVER) }) else { return "{}".into() };
    let u = Uia { a };
    let Ok(root) = (unsafe { u.a.GetRootElement() }) else { return "{}".into() };
    let Ok(cls) = (unsafe { u.a.CreatePropertyCondition(UIA_ClassNamePropertyId, &VARIANT::from(BSTR::from("Chrome_WidgetWin_1"))) }) else { return "{}".into() };
    let Some(tab_cond) = u.cond_type(UIA_TabItemControlTypeId) else { return "{}".into() };
    let windows: Vec<IUIAutomationElement> = u
        .all(&root, TreeScope_Children, &cls)
        .into_iter()
        .filter(|w| unsafe { w.CurrentProcessId() }.is_ok_and(|p| pids.contains(&(p as u32))))
        .collect();

    let want = norm(title);
    for w in &windows {
        for tab in u.all(w, TreeScope_Descendants, &tab_cond) {
            let n = name(&tab);
            if n.is_empty() {
                continue;
            }
            // the tab the browser says is sounding, or failing that one titled like the track
            let mine = plays_audio(&n) || (!want.is_empty() && norm(&n).contains(&want));
            if !mine {
                continue;
            }
            /* The address bar is the straight answer, and it is there whenever the tab
             * making the sound is also the one in front. */
            if selected(&tab) {
                let host = host_of(&u.url_of(w));
                if !host.is_empty() {
                    return format!("{{\"name\":\"{}\",\"host\":\"{}\"}}", jstr(&name_of(&host)), jstr(&host));
                }
            }
            /* Playing in a tab behind this one, so there is no address to read. Most pages put
             * their site at the end of their title, which is the next best thing and is right
             * far more often than it is wrong. */
            let named = site_in_title(&tab_title(&n));
            if !named.is_empty() {
                return format!("{{\"name\":\"{}\",\"host\":\"{}\"}}", jstr(&named), jstr(&host_for(&named)));
            }
        }
    }
    "{}".into()
}

/// UI Automation wants an apartment of its own, the same way yt_url takes one.
pub fn site(proc: &str, title: &str) -> String {
    let (proc, title) = (proc.to_string(), title.to_string());
    std::thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        }
        site_find(&proc, &title)
    })
    .join()
    .unwrap_or_else(|_| "{}".into())
}

/// {"url","how"} for the video `title` playing in browser `proc` ("chrome", "msedge", ...).
pub fn yt_url(proc: &str, title: &str) -> String {
    let (proc, title) = (proc.to_string(), title.to_string());
    std::thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        }
        find(&proc, &title)
    })
    .join()
    .unwrap_or_else(|_| json("", "not-found"))
}
