//! Per-app volume: Windows' own volume mixer, as a page on the island.
//!
//! Windows gives every process that plays sound an audio session on the output device, each with
//! its own volume and mute. This walks that list the same way players.rs does, and adds the two
//! things players.rs has no use for: reading and writing a single session's level.
//!
//! The device is looked up on every call, so switching to headphones is followed with no extra
//! work — the same choice audio.rs makes, for the same reason.
//!
//! Sessions with no process behind them (the system sounds session, and anything that has just
//! exited) are left out: a slider that moves nothing is worse than no slider.
use serde_json::{json, Value};
use windows::core::Interface;
use windows::Win32::{
    Media::Audio::{
        eMultimedia, eRender, Endpoints::IAudioMeterInformation, AudioSessionStateExpired, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator,
    },
    System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED},
};

/// Run `f` for every live session on the default output, newest device state each time.
fn each<T>(mut f: impl FnMut(&IAudioSessionControl2, u32, &ISimpleAudioVolume, f32) -> Option<T>) -> Vec<T> {
    let mut out = Vec::new();
    unsafe {
        // These run on a worker thread spawned per call, which has no COM apartment of its own,
        // and CoCreateInstance needs one — without this the enumerator fails and the mixer looks
        // as though nothing is playing. Calling it again on a thread that already joined the MTA
        // returns S_FALSE and changes nothing.
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let mut look = || -> windows::core::Result<()> {
            let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let dev = en.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
            let mgr: IAudioSessionManager2 = dev.Activate(CLSCTX_ALL, None)?;
            let list = mgr.GetSessionEnumerator()?;
            for i in 0..list.GetCount()? {
                let Ok(s) = list.GetSession(i) else { continue };
                let Ok(c) = s.cast::<IAudioSessionControl2>() else { continue };
                // a session whose process is gone still sits in the list for a while
                if c.GetState().ok() == Some(AudioSessionStateExpired) {
                    continue;
                }
                let Ok(pid) = c.GetProcessId() else { continue };
                if pid == 0 {
                    continue; // the system sounds session: no window, no app, nothing to name it
                }
                let Ok(vol) = s.cast::<ISimpleAudioVolume>() else { continue };
                let peak = s.cast::<IAudioMeterInformation>().and_then(|m| m.GetPeakValue()).unwrap_or(0.0);
                if let Some(v) = f(&c, pid, &vol, peak) {
                    out.push(v);
                }
            }
            Ok(())
        };
        let _ = look();
    }
    out
}

/// Every app that has sound open right now: `[{ pid, name, vol, muted, peak }]`.
///
/// One app can hold several sessions (a browser does, one per tab that plays). They are folded
/// into one row per process: the mixer in Windows shows the app, not its plumbing, and so does
/// this. The row's level is the loudest of its sessions, which is the one you would reach for.
pub fn list() -> Value {
    let mut rows: Vec<(u32, String, f32, bool, f32)> = Vec::new();
    each(|_, pid, vol, peak| {
        let v = unsafe { vol.GetMasterVolume().unwrap_or(0.0) };
        let m = unsafe { vol.GetMute().map(|b| b.as_bool()).unwrap_or(false) };
        Some((pid, crate::win::process_name(pid), v, m, peak))
    })
    .into_iter()
    .for_each(|(pid, name, v, m, peak)| {
        if name.is_empty() {
            return;
        }
        match rows.iter_mut().find(|r| r.0 == pid) {
            Some(r) => {
                r.2 = r.2.max(v);
                r.3 = r.3 && m; // muted only while every one of its sessions is
                r.4 = r.4.max(peak);
            }
            None => rows.push((pid, name, v, m, peak)),
        }
    });
    rows.sort_by(|a, b| a.1.to_lowercase().cmp(&b.1.to_lowercase()));
    Value::Array(
        rows.into_iter()
            .map(|(pid, name, v, m, peak)| json!({ "pid": pid, "name": name, "vol": v, "muted": m, "peak": peak }))
            .collect(),
    )
}

/// Set one app's level, 0..1. Every session that process holds moves together.
pub fn set(pid: u32, level: f32) -> bool {
    let level = level.clamp(0.0, 1.0);
    !each(|_, p, vol, _| {
        if p != pid {
            return None;
        }
        unsafe { vol.SetMasterVolume(level, std::ptr::null()).ok()? };
        Some(())
    })
    .is_empty()
}

/// Mute or unmute one app, all of its sessions together.
pub fn mute(pid: u32, on: bool) -> bool {
    !each(|_, p, vol, _| {
        if p != pid {
            return None;
        }
        unsafe { vol.SetMute(on, std::ptr::null()).ok()? };
        Some(())
    })
    .is_empty()
}
