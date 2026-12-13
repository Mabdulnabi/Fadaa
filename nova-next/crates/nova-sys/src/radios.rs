//! Wi-Fi and Bluetooth, through Windows' own radio manager (Control Center, views/control.js).
//!
//! `Radio::GetRadiosAsync` is the only supported way to turn these on and off from a desktop app:
//! it is what the Action Centre toggles use, so a flip here and a flip there mean the same thing
//! to Windows. Two things are worth knowing before changing this file:
//!
//!   * `RequestAccessAsync` must be awaited once per process before any `SetStateAsync` call, or
//!     every set returns DeniedByUser. Reading state needs no such thing.
//!   * A machine can carry several radios of one kind (a laptop with a USB dongle). The state we
//!     report is "any of them is on", and a set is applied to all of them, which is what the user
//!     means by "Wi-Fi off".
//!
//! Every call is best effort: a desktop with no Wi-Fi radio reports None, and the panel then
//! leaves that tile out rather than showing a switch that does nothing.
use windows::Devices::Radios::{Radio, RadioAccessStatus, RadioKind, RadioState};

use crate::media::wait;

/// How long any one radio call is given. The radio manager answers in a few ms when it is healthy;
/// a flaky Bluetooth stack can hang, and the island must not hang with it.
const MS: u64 = 1500;

/// Which radio a tile is about.
#[derive(Clone, Copy, PartialEq)]
pub enum Kind {
    WiFi,
    Bluetooth,
}

impl Kind {
    fn matches(self, k: RadioKind) -> bool {
        match self {
            Kind::WiFi => k == RadioKind::WiFi,
            Kind::Bluetooth => k == RadioKind::Bluetooth,
        }
    }

    pub fn from_str(s: &str) -> Option<Self> {
        match s {
            "wifi" => Some(Kind::WiFi),
            "bluetooth" => Some(Kind::Bluetooth),
            _ => None,
        }
    }
}

fn radios() -> Vec<Radio> {
    let Some(list) = wait(Radio::GetRadiosAsync(), MS) else { return Vec::new() };
    list.into_iter().collect()
}

/// `Some(true)` if any radio of this kind is on, `Some(false)` if they are all off, `None` if the
/// machine has none — the tile is then not shown at all.
pub fn state(kind: Kind) -> Option<bool> {
    let mut found = false;
    let mut on = false;
    for r in radios() {
        if r.Kind().map(|k| kind.matches(k)).unwrap_or(false) {
            found = true;
            on |= r.State().map(|s| s == RadioState::On).unwrap_or(false);
        }
    }
    found.then_some(on)
}

/// Turn every radio of this kind on or off. Returns whether Windows let us.
pub fn set(kind: Kind, on: bool) -> bool {
    // once per process, and before the first set: without it every set is DeniedByUser
    if !matches!(wait(Radio::RequestAccessAsync(), MS), Some(RadioAccessStatus::Allowed)) {
        return false;
    }
    let want = if on { RadioState::On } else { RadioState::Off };
    let mut done = false;
    for r in radios() {
        if r.Kind().map(|k| kind.matches(k)).unwrap_or(false) {
            done |= matches!(wait(r.SetStateAsync(want), MS), Some(RadioAccessStatus::Allowed));
        }
    }
    done
}
