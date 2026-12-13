//! Mobile Hotspot, through Windows' own tethering manager (Control Center, the Mode/Hotspot tiles).
//!
//! `NetworkOperatorTetheringManager` is built around one idea: a hotspot shares *a* connection,
//! so everything here hangs off the connection profile the machine is currently using to reach
//! the internet. No profile — no hotspot, and the tile is not drawn.
//!
//! Three ways this legitimately comes back as "not available", all of which must look the same to
//! the panel rather than like a failure:
//!
//!   * The machine has no internet connection profile at all (nothing to share).
//!   * The profile cannot be shared: a Wi-Fi adapter whose driver does not support hosted
//!     networks, Ethernet on some builds, a VPN or a metered-blocked profile.
//!   * The tethering manager refuses to be created for an unpackaged desktop process. This varies
//!     by Windows build, and it throws rather than returning an error code, so every call here is
//!     written to swallow it.
//!
//! Starting and stopping are genuinely slow — the adapter is reconfigured and the soft AP brought
//! up — so they are given a long window and must never run on the UI thread.
use windows::Networking::Connectivity::NetworkInformation;
use windows::Networking::NetworkOperators::{
    NetworkOperatorTetheringManager, TetheringCapability, TetheringOperationStatus, TetheringOperationalState,
};

use crate::media::wait;

/// Starting a soft AP is seconds, not milliseconds: the adapter is reconfigured on the way up.
/// Shorter than this and we report a failure for a hotspot that is about to come up fine.
const MS: u64 = 12_000;

/// The tethering manager for the connection the machine is using right now, or `None` when there
/// is nothing to share or this build will not hand one over.
fn manager() -> Option<NetworkOperatorTetheringManager> {
    let profile = NetworkInformation::GetInternetConnectionProfile().ok()?;
    // Asking first keeps the common "this adapter cannot share" case out of the catch below,
    // where it would be indistinguishable from a real fault.
    let cap = NetworkOperatorTetheringManager::GetTetheringCapabilityFromConnectionProfile(&profile).ok()?;
    if cap != TetheringCapability::Enabled {
        return None;
    }
    NetworkOperatorTetheringManager::CreateFromConnectionProfile(&profile).ok()
}

/// `Some(true)` when the hotspot is on, `Some(false)` when it is off, `None` when this machine
/// cannot share its connection — the panel then draws no tile at all, rather than a switch that
/// would do nothing.
pub fn state() -> Option<bool> {
    let m = manager()?;
    match m.TetheringOperationalState().ok()? {
        TetheringOperationalState::On => Some(true),
        TetheringOperationalState::Off => Some(false),
        // InTransition is a hotspot on its way up or down. Reporting it as its destination would
        // be a guess, so it reads as on: something is running, and the user's next click should
        // be the one that stops it.
        TetheringOperationalState::InTransition => Some(true),
        _ => None,
    }
}

/// Turn the hotspot on or off. Returns whether Windows accepted it — not whether the state has
/// finished changing, which the next read reports.
pub fn set(on: bool) -> bool {
    let Some(m) = manager() else { return false };
    let op = if on { m.StartTetheringAsync() } else { m.StopTetheringAsync() };
    // A result that never arrives within the window is not a success. Saying it was would leave
    // the tile lit over a hotspot that is not up.
    wait(op, MS)
        .and_then(|r| r.Status().ok())
        .map(|s| s == TetheringOperationStatus::Success)
        .unwrap_or(false)
}
