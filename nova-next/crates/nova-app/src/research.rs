// The Research Memory window (the Research Memory plugin): where decisions are actually written.
//
// The island cannot be typed into -- it is a notch, and its window is created WS_EX_NOACTIVATE so
// that clicking it never takes the keyboard away from whatever the person is working in. That is
// right for a notch and useless for writing, so the record itself is written here, in a window
// like the Tasks one.
//
// The log is kept in the app's generic store under "research/log", which the island panel reads
// too; neither side holds a second copy, and there is nothing here to keep in step.
use std::{cell::RefCell, rc::Rc};

use crate::{prefs::Kind, App};

/// Whether the Research Memory plugin is installed and on.
pub fn active(a: &Rc<RefCell<App>>) -> bool {
    let list = a.borrow().plugins.active();
    list.as_array().is_some_and(|l| l.iter().any(|p| p["kind"] == "research-log"))
}

/// The plugin list changed: the window goes when the plugin does.
pub fn plugins_changed(a: &Rc<RefCell<App>>) {
    if !active(a) {
        crate::prefs::close_kind(Kind::Research);
    }
}
