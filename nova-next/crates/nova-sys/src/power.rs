//! The session actions the Control Center offers (views/control.js): lock, sign out, sleep,
//! restart, shut down.
//!
//! Each one ends the user's session or the machine's, so none of them is ever called except from a
//! click the user just made: the island never decides to do one of these on its own, and nothing
//! here runs on a timer, a feature flag or an event.
//!
//! Restart and shut down need SeShutdownPrivilege, which a process holds but does not have enabled
//! by default; `allow_shutdown` enables it for this process right before the call.
use windows::Win32::{
    Foundation::{CloseHandle, HANDLE, LUID},
    Security::{
        AdjustTokenPrivileges, LookupPrivilegeValueW, LUID_AND_ATTRIBUTES, SE_PRIVILEGE_ENABLED,
        TOKEN_ADJUST_PRIVILEGES, TOKEN_PRIVILEGES, TOKEN_QUERY,
    },
    System::{
        Power::SetSuspendState,
        Shutdown::{
            ExitWindowsEx, LockWorkStation, EWX_LOGOFF, EWX_REBOOT, EWX_SHUTDOWN,
            SHUTDOWN_REASON, EXIT_WINDOWS_FLAGS,
        },
        Threading::{GetCurrentProcess, OpenProcessToken},
    },
};
use windows::core::w;

/// What the user picked.
#[derive(Clone, Copy)]
pub enum Action {
    Lock,
    SignOut,
    Sleep,
    Restart,
    ShutDown,
}

impl Action {
    pub fn from_str(s: &str) -> Option<Self> {
        match s {
            "lock" => Some(Action::Lock),
            "signout" => Some(Action::SignOut),
            "sleep" => Some(Action::Sleep),
            "restart" => Some(Action::Restart),
            "shutdown" => Some(Action::ShutDown),
            _ => None,
        }
    }

    /// Whether this one takes the whole machine down, so the caller can ask first.
    pub fn is_grave(self) -> bool {
        matches!(self, Action::Restart | Action::ShutDown | Action::SignOut)
    }
}

/// Enable SeShutdownPrivilege on this process. Held but not enabled by default, so restart and
/// shut down fail with ERROR_PRIVILEGE_NOT_HELD without it.
fn allow_shutdown() -> bool {
    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut luid = LUID::default();
        let ok = LookupPrivilegeValueW(None, w!("SeShutdownPrivilege"), &mut luid).is_ok() && {
            let tp = TOKEN_PRIVILEGES {
                PrivilegeCount: 1,
                Privileges: [LUID_AND_ATTRIBUTES { Luid: luid, Attributes: SE_PRIVILEGE_ENABLED }],
            };
            AdjustTokenPrivileges(token, false, Some(&tp), 0, None, None).is_ok()
        };
        let _ = CloseHandle(token);
        ok
    }
}

/// Do it. Returns whether Windows accepted the request; Lock and Sleep return once the machine is
/// back, so the caller should not wait on them for a UI update.
pub fn run(action: Action) -> bool {
    unsafe {
        match action {
            Action::Lock => LockWorkStation().is_ok(),
            // false, false: hibernate off, and let drivers refuse if something is mid-write
            Action::Sleep => SetSuspendState(false, false, false),
            Action::SignOut => ExitWindowsEx(EWX_LOGOFF, SHUTDOWN_REASON(0)).is_ok(),
            Action::Restart => allow_shutdown() && exit(EWX_REBOOT),
            Action::ShutDown => allow_shutdown() && exit(EWX_SHUTDOWN),
        }
    }
}

unsafe fn exit(flag: EXIT_WINDOWS_FLAGS) -> bool {
    // SHTDN_REASON_MAJOR_OTHER | SHTDN_REASON_MINOR_OTHER | SHTDN_REASON_FLAG_PLANNED
    ExitWindowsEx(flag, SHUTDOWN_REASON(0x8000_0000 | 0x0000_0000 | 0x0000_0000)).is_ok()
}
