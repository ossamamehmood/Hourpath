//! macOS implementation.
//!
//! Key and mouse *counts* come from the system's own event counters
//! (CGEventSourceCounterForEventType): no keyboard hook, no record of which
//! keys, and no Accessibility permission. Idle time comes from the same API.
//! The app in front comes from the window list; its window title needs the
//! Screen Recording permission, which screenshots need anyway.

use std::sync::Mutex;

type StateId = i32;
type EventType = u32;

const COMBINED_SESSION: StateId = 0;
const ANY_INPUT: EventType = u32::MAX;
const KEY_DOWN: EventType = 10;
const LEFT_DOWN: EventType = 1;
const RIGHT_DOWN: EventType = 3;
const OTHER_DOWN: EventType = 25;
const SCROLL: EventType = 22;
const MOVED: EventType = 5;

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventSourceCounterForEventType(state: StateId, event: EventType) -> u32;
    fn CGEventSourceSecondsSinceLastEventType(state: StateId, event: EventType) -> f64;
}

#[derive(Default)]
struct Last {
    started: bool,
    keys: u32,
    clicks: u32,
    moves: u32,
}

static LAST: Mutex<Last> = Mutex::new(Last { started: false, keys: 0, clicks: 0, moves: 0 });

fn read() -> (u32, u32, u32) {
    unsafe {
        let keys = CGEventSourceCounterForEventType(COMBINED_SESSION, KEY_DOWN);
        let clicks = CGEventSourceCounterForEventType(COMBINED_SESSION, LEFT_DOWN)
            .wrapping_add(CGEventSourceCounterForEventType(COMBINED_SESSION, RIGHT_DOWN))
            .wrapping_add(CGEventSourceCounterForEventType(COMBINED_SESSION, OTHER_DOWN))
            .wrapping_add(CGEventSourceCounterForEventType(COMBINED_SESSION, SCROLL));
        let moves = CGEventSourceCounterForEventType(COMBINED_SESSION, MOVED);
        (keys, clicks, moves)
    }
}

pub fn start_input_counter() {
    let (keys, clicks, moves) = read();
    if let Ok(mut l) = LAST.lock() {
        *l = Last { started: true, keys, clicks, moves };
    }
}

/// Key presses and mouse events since the last call. Mouse movement counts
/// one per 25 move events, roughly matching the Windows app's 4 per second.
pub fn take_counts() -> (u32, u32) {
    let (keys, clicks, moves) = read();
    let Ok(mut l) = LAST.lock() else { return (0, 0) };
    if !l.started {
        *l = Last { started: true, keys, clicks, moves };
        return (0, 0);
    }
    let dk = keys.wrapping_sub(l.keys);
    let dc = clicks.wrapping_sub(l.clicks);
    let dm = moves.wrapping_sub(l.moves);
    *l = Last { started: true, keys, clicks, moves };
    // A counter reset (sleep, log-out) shows up as a huge wrap: ignore it.
    let sane = |v: u32| if v > 50_000 { 0 } else { v };
    (sane(dk), sane(dc).saturating_add(sane(dm) / 25))
}

/// Seconds since the last keyboard or mouse input.
pub fn idle_seconds() -> u64 {
    let s = unsafe { CGEventSourceSecondsSinceLastEventType(COMBINED_SESSION, ANY_INPUT) };
    if s.is_finite() && s > 0.0 {
        s as u64
    } else {
        0
    }
}

/// The app in front and its window title (the title is empty until Screen
/// Recording is allowed).
pub fn active_app() -> Option<(String, String)> {
    let w = active_win_pos_rs::get_active_window().ok()?;
    let name = w.app_name.trim().to_string();
    if name.is_empty() {
        return None;
    }
    Some((name, w.title))
}

/// The name people gave this Mac ("Maya's MacBook Pro").
pub fn computer_name() -> Option<String> {
    let out = std::process::Command::new("/usr/sbin/scutil").args(["--get", "ComputerName"]).output().ok()?;
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counters_and_idle_are_sane() {
        start_input_counter();
        let (k, m) = take_counts();
        assert!(k < 50_000 && m < 50_000);
        assert!(idle_seconds() < 10 * 86_400 * 365);
        let _ = active_app();
        assert!(computer_name().map(|n| !n.is_empty()).unwrap_or(true));
    }
}
