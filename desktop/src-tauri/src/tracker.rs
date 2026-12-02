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

/// Screenshot timing: random, but averaging one per interval. Gaps are drawn
/// from 60–140% of the interval, which never breaks the server's rule of at
/// least half an interval between captures of the same screen.
pub fn next_gap_seconds(interval_min: u32, rng: &mut impl Rng) -> i64 {
    let base = (interval_min.max(1) as f64) * 60.0;
    let lo = (base * 0.6).max(45.0);
    let hi = (base * 1.4).max(lo + 1.0);
    rng.gen_range(lo..hi).round() as i64
}

/// The first capture after the timer starts comes sooner, so a short task still gets one.
pub fn first_gap_seconds(interval_min: u32, rng: &mut impl Rng) -> i64 {
    let base = (interval_min.max(1) as f64) * 60.0;
    rng.gen_range(20.0..(base * 0.5).max(21.0)).round() as i64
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
    fn screenshot_gaps_average_the_interval_and_respect_the_server_minimum() {
        let mut rng = rand::rngs::StdRng::seed_from_u64(7);
        for interval in [1u32, 5, 10, 30] {
            let gaps: Vec<i64> = (0..2000).map(|_| next_gap_seconds(interval, &mut rng)).collect();
            let min = (interval as i64 * 60) / 2;
            assert!(gaps.iter().all(|g| *g >= min.max(45)), "interval {interval}");
            let mean = gaps.iter().sum::<i64>() as f64 / gaps.len() as f64;
            let target = (interval as f64 * 60.0).max(45.0);
            assert!((mean - target).abs() / target < 0.1, "interval {interval}: mean {mean}");
        }
        let f = first_gap_seconds(10, &mut rng);
        assert!((20..=300).contains(&f));
    }
}
