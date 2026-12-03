//! Pure tracking logic, kept free of the OS and network so it can be tested:
//! the per-slot accumulator and the screenshot schedule.

use std::collections::HashMap;

use chrono::{DateTime, TimeZone, Utc};
use rand::Rng;

use crate::api::{AppSeconds, SlotReport};

pub const SLOT_SECONDS: i64 = 600;

pub fn slot_of(t: DateTime<Utc>) -> i64 {
    t.timestamp().div_euclid(SLOT_SECONDS) * SLOT_SECONDS
}

pub fn iso(ts: i64) -> String {
    Utc.timestamp_opt(ts, 0).single().unwrap_or_default().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

/// What happened in one 10-minute slot, built up tick by tick.
#[derive(Debug, Clone)]
pub struct SlotAcc {
    pub ws: String,
    pub slot: i64,
    pub tracked: u32,
    pub active: u32,
    pub keys: u32,
    pub mouse: u32,
    apps: HashMap<(String, String), u32>,
}

impl SlotAcc {
    pub fn new(ws: &str, slot: i64) -> Self {
        SlotAcc { ws: ws.into(), slot, tracked: 0, active: 0, keys: 0, mouse: 0, apps: HashMap::new() }
    }

    /// Add `secs` seconds of tracked time. `active` means there was keyboard or
    /// mouse input during them. Window titles are only kept when allowed.
    pub fn add(&mut self, secs: u32, active: bool, keys: u32, mouse: u32, app: Option<(String, String)>, titles: bool) {
        let room = (SLOT_SECONDS as u32).saturating_sub(self.tracked);
        let secs = secs.min(room);
        self.tracked += secs;
        if active {
            self.active = (self.active + secs).min(self.tracked);
        }
        self.keys = self.keys.saturating_add(keys).min(100_000);
        self.mouse = self.mouse.saturating_add(mouse).min(100_000);
        if let Some((name, title)) = app {
            let name: String = name.trim().chars().take(120).collect();
            if !name.is_empty() && secs > 0 {
                let title = if titles { title.trim().chars().take(300).collect() } else { String::new() };
                *self.apps.entry((name, title)).or_insert(0) += secs;
            }
        }
    }

    pub fn is_empty(&self) -> bool {
        self.tracked == 0
    }

    /// The report for the server. Apps only when the workspace records them;
    /// the server re-checks all of this anyway.
    pub fn report(&self, with_apps: bool) -> SlotReport {
        let mut apps: Vec<AppSeconds> = if with_apps {
            self.apps
                .iter()
                .map(|((name, title), s)| AppSeconds {
                    name: name.clone(),
                    title: if title.is_empty() { None } else { Some(title.clone()) },
                    seconds: *s,
                })
                .collect()
        } else {
            vec![]
        };
        apps.sort_by(|a, b| b.seconds.cmp(&a.seconds).then(a.name.cmp(&b.name)));
        apps.truncate(20);
        SlotReport { slot_start: iso(self.slot), active_seconds: self.active, keyboard: self.keys, mouse: self.mouse, apps }
    }
}

/// Screenshot timing: one capture in every clock-aligned interval window
/// (with 10 minutes: 9:00-9:10, 9:10-9:20, ...), at a random moment at least
/// 20 seconds clear of both edges. The server accepts one per screen per
/// window, and every 10-minute block in the Timeline gets its screenshot.
pub fn pick_in_window(from_ms: i64, window_ms: i64, r: f64) -> i64 {
    let margin = 20_000.min(window_ms / 4);
    let start = from_ms.div_euclid(window_ms) * window_ms;
    let lo = (start + margin).max(from_ms + 2_000);
    let hi = start + window_ms - margin;
    if lo < hi {
        return lo + ((hi - lo) as f64 * r) as i64;
    }
    let next = start + window_ms;
    next + margin + ((window_ms - 2 * margin) as f64 * r) as i64
}

/// The first capture after the timer starts: a few seconds in, so the
/// current block is covered (unless the window is about to end).
pub fn first_capture_at(now_ms: i64, window_ms: i64) -> i64 {
    let end = now_ms.div_euclid(window_ms) * window_ms + window_ms;
    if end - now_ms > 23_000 {
        now_ms + 3_000
    } else {
        // Too close to the edge: take it just after the next window opens,
        // so the start of the session isn't left waiting for minutes.
        end + 8_000
    }
}

/// After a capture, a random moment in the next window.
pub fn next_capture_after(prev_ms: i64, window_ms: i64, rng: &mut impl Rng) -> i64 {
    pick_in_window(prev_ms.div_euclid(window_ms) * window_ms + window_ms, window_ms, rng.gen())
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::SeedableRng;

    #[test]
    fn slots_are_ten_minute_boundaries() {
        let t = Utc.with_ymd_and_hms(2026, 12, 2, 10, 17, 42).unwrap();
        assert_eq!(iso(slot_of(t)), "2026-12-02T10:10:00.000Z");
    }

    #[test]
    fn accumulates_and_caps_at_the_slot_length() {
        let mut a = SlotAcc::new("acme", 0);
        for i in 0..400 {
            let app = Some(("Figma".to_string(), format!("Design {}", i % 2)));
            a.add(2, i % 4 != 0, 3, 5, app, false);
        }
        assert_eq!(a.tracked, 600);
        assert_eq!(a.active, 450);
        let r = a.report(true);
        assert_eq!(r.apps.len(), 1, "titles merged when titles are off");
        assert_eq!(r.apps[0].title, None);
        assert_eq!(r.apps[0].seconds, 600);
        assert_eq!(r.keyboard, 1200);
    }

    #[test]
    fn keeps_titles_only_when_allowed_and_drops_apps_when_off() {
        let mut a = SlotAcc::new("acme", 0);
        a.add(10, true, 0, 0, Some(("Figma".into(), "Pricing".into())), true);
        a.add(4, true, 0, 0, Some(("Slack".into(), "#general".into())), true);
        let r = a.report(true);
        assert_eq!(r.apps[0].title.as_deref(), Some("Pricing"));
        assert_eq!(r.apps[1].name, "Slack");
        assert!(a.report(false).apps.is_empty());
    }

    #[test]
    fn one_capture_in_every_window() {
        let mut rng = rand::rngs::StdRng::seed_from_u64(7);
        for interval in [1i64, 5, 10, 30] {
            let w = interval * 60_000;
            let start = Utc.with_ymd_and_hms(2026, 12, 2, 23, 5, 17).unwrap().timestamp_millis();
            let mut t = first_capture_at(start, w);
            assert_eq!(t, start + 3_000, "first capture comes soon after start");
            for _ in 0..500 {
                let next = next_capture_after(t, w, &mut rng);
                // Exactly the next window, never skipping one, never two in one.
                assert_eq!(next.div_euclid(w), t.div_euclid(w) + 1, "interval {interval}");
                let off = next.rem_euclid(w);
                assert!(off >= 20_000.min(w / 4) && off <= w - 20_000.min(w / 4));
                t = next;
            }
        }
        // Started 10 seconds before a window ends: the first capture moves to the next window.
        let late = Utc.with_ymd_and_hms(2026, 12, 2, 23, 19, 50).unwrap().timestamp_millis();
        let f = first_capture_at(late, 600_000);
        assert_eq!(f.div_euclid(600_000), late.div_euclid(600_000) + 1);
        assert!(f - late <= 20_000, "and still within seconds of starting");
    }
}
