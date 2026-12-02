//! Local storage: the device token (in the OS credential store), settings,
//! and the offline queue of screenshots and activity waiting to upload.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

use crate::api::{Api, ApiError, SlotReport};

const KEYRING_SERVICE: &str = "app.hourpath.desktop";
const KEYRING_USER: &str = "device-token";

/// The device token lives in Windows Credential Manager, never in a plain file.
pub fn load_token() -> Option<String> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER).ok()?.get_password().ok().filter(|t| t.starts_with("hpd_"))
}

pub fn save_token(token: &str) -> bool {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER).and_then(|e| e.set_password(token)).is_ok()
}

pub fn clear_token() {
    if let Ok(e) = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER) {
        let _ = e.delete_credential();
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Workspace new timers start in.
    pub workspace: Option<String>,
    /// Minutes without keyboard or mouse before asking what to do with the time.
    pub idle_minutes: u32,
    /// Has the person seen the "what this app records" screen?
    pub seen_privacy: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { workspace: None, idle_minutes: 10, seen_privacy: false }
    }
}

impl Settings {
    pub fn load(dir: &Path) -> Settings {
        fs::read(dir.join("settings.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
    }
    pub fn save(&self, dir: &Path) {
        let _ = fs::create_dir_all(dir);
        let tmp = dir.join("settings.json.tmp");
        if fs::write(&tmp, serde_json::to_vec_pretty(self).unwrap_or_default()).is_ok() {
            let _ = fs::rename(tmp, dir.join("settings.json"));
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ShotMeta {
    ws: String,
    width: u32,
    height: u32,
    screen_index: u32,
    captured_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SlotFile {
    ws: String,
    report: SlotReport,
}

#[derive(Debug, PartialEq)]
pub enum Flush {
    /// Everything that could be sent was sent (or dropped as rejected).
    Done,
    /// Stopped early: offline or rate limited. Try again later.
    Paused,
    /// The token no longer works.
    SignedOut,
}

/// Screenshots older than this can't be accepted by the server anymore.
const SHOT_MAX_AGE_SECS: i64 = 23 * 3600;
const MAX_QUEUED_SHOTS: usize = 400;

pub struct Queue {
    shots: PathBuf,
    slots: PathBuf,
}

impl Queue {
    pub fn new(root: &Path) -> Queue {
        let q = Queue { shots: root.join("queue").join("shots"), slots: root.join("queue").join("slots") };
        let _ = fs::create_dir_all(&q.shots);
        let _ = fs::create_dir_all(&q.slots);
        q
    }

    pub fn push_shot(&self, ws: &str, captured_at: &str, e: &crate::capture::Encoded) {
        let id = uuid::Uuid::new_v4().to_string();
        let meta = ShotMeta {
            ws: ws.into(),
            width: e.width,
            height: e.height,
            screen_index: e.screen_index,
            captured_at: captured_at.into(),
        };
        let ok = fs::write(self.shots.join(format!("{id}.webp")), &e.image).is_ok()
            && e.thumb.as_ref().map(|t| fs::write(self.shots.join(format!("{id}.thumb.webp")), t).is_ok()).unwrap_or(true);
        // Meta last: a shot only counts once all its files are on disk.
        if ok {
            let _ = fs::write(self.shots.join(format!("{id}.json")), serde_json::to_vec(&meta).unwrap_or_default());
        }
        self.trim();
    }

    /// Store (or replace) one slot's report.
    pub fn put_slot(&self, ws: &str, report: &SlotReport) {
        let name = format!("{}__{}.json", safe(ws), safe(&report.slot_start));
        let body = SlotFile { ws: ws.into(), report: report.clone() };
        let tmp = self.slots.join(format!("{name}.tmp"));
        if fs::write(&tmp, serde_json::to_vec(&body).unwrap_or_default()).is_ok() {
            let _ = fs::rename(tmp, self.slots.join(name));
        }
    }

    fn files(dir: &Path, suffix: &str) -> Vec<PathBuf> {
        let mut v: Vec<PathBuf> = fs::read_dir(dir)
            .map(|r| r.filter_map(|e| e.ok().map(|e| e.path())).filter(|p| p.to_string_lossy().ends_with(suffix)).collect())
            .unwrap_or_default();
        v.sort();
        v
    }

    fn shot_metas(&self) -> Vec<(PathBuf, ShotMeta)> {
        let mut v: Vec<(PathBuf, ShotMeta)> = Self::files(&self.shots, ".json")
            .into_iter()
            .filter_map(|p| {
                let m: ShotMeta = serde_json::from_slice(&fs::read(&p).ok()?).ok()?;
                Some((p, m))
            })
            .collect();
        v.sort_by(|a, b| a.1.captured_at.cmp(&b.1.captured_at));
        v
    }

    fn remove_shot(meta_path: &Path) {
        let stem = meta_path.with_extension("");
        let _ = fs::remove_file(stem.with_extension("webp"));
        let _ = fs::remove_file(PathBuf::from(format!("{}.thumb.webp", stem.to_string_lossy())));
        let _ = fs::remove_file(meta_path);
    }

    /// Drop shots too old for the server, and the oldest beyond the cap.
    fn trim(&self) {
        let metas = self.shot_metas();
        let now = chrono::Utc::now();
        let total = metas.len();
        for (i, (p, m)) in metas.iter().enumerate() {
            let old = chrono::DateTime::parse_from_rfc3339(&m.captured_at)
                .map(|t| (now - t.with_timezone(&chrono::Utc)).num_seconds() > SHOT_MAX_AGE_SECS)
                .unwrap_or(true);
            if old || total - i > MAX_QUEUED_SHOTS {
                Self::remove_shot(p);
            }
        }
    }

    pub fn pending(&self) -> (usize, usize) {
        (Self::files(&self.shots, ".json").len(), Self::files(&self.slots, ".json").len())
    }

    /// Send what's waiting, oldest first. Rejected items are dropped (the
    /// server will never accept them); network problems stop the run.
    pub async fn flush(&self, api: &Api, token: &str) -> Flush {
        self.trim();
        // Activity, batched per workspace.
        let mut by_ws: std::collections::BTreeMap<String, Vec<(PathBuf, SlotReport)>> = Default::default();
        for p in Self::files(&self.slots, ".json") {
            match fs::read(&p).ok().and_then(|b| serde_json::from_slice::<SlotFile>(&b).ok()) {
                Some(f) => by_ws.entry(f.ws).or_default().push((p, f.report)),
                None => {
                    let _ = fs::remove_file(&p);
                }
            }
        }
        for (ws, items) in by_ws {
            for chunk in items.chunks(30) {
                let reports: Vec<SlotReport> = chunk.iter().map(|(_, r)| r.clone()).collect();
                match api.activity(token, &ws, &reports).await {
                    Ok(_) | Err(ApiError::Rejected { .. }) => {
                        for (p, _) in chunk {
                            let _ = fs::remove_file(p);
                        }
                    }
                    Err(ApiError::Unauthorized) => return Flush::SignedOut,
                    Err(_) => return Flush::Paused,
                }
            }
        }
        // Screenshots, one at a time.
        for (p, m) in self.shot_metas() {
            let stem = p.with_extension("");
            let Ok(image) = fs::read(stem.with_extension("webp")) else {
                Self::remove_shot(&p);
                continue;
            };
            let thumb = fs::read(PathBuf::from(format!("{}.thumb.webp", stem.to_string_lossy()))).ok();
            let shot = crate::api::Shot {
                image: &image,
                thumb: thumb.as_deref(),
                width: m.width,
                height: m.height,
                screen_index: m.screen_index,
                captured_at: &m.captured_at,
            };
            match api.screenshot(token, &m.ws, shot).await {
                Ok(()) | Err(ApiError::Rejected { .. }) => Self::remove_shot(&p),
                Err(ApiError::Unauthorized) => return Flush::SignedOut,
                Err(_) => return Flush::Paused,
            }
        }
        Flush::Done
    }

    /// Signing out discards anything not yet sent.
    pub fn clear(&self) {
        for dir in [&self.shots, &self.slots] {
            if let Ok(r) = fs::read_dir(dir) {
                for e in r.flatten() {
                    let _ = fs::remove_file(e.path());
                }
            }
        }
    }
}

fn safe(s: &str) -> String {
    s.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '_' }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp() -> PathBuf {
        let p = std::env::temp_dir().join(format!("hp-q-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn report(slot: &str, active: u32) -> SlotReport {
        SlotReport { slot_start: slot.into(), active_seconds: active, keyboard: 1, mouse: 2, apps: vec![] }
    }

    #[test]
    fn a_slot_sent_twice_is_stored_once_with_the_latest_numbers() {
        let q = Queue::new(&tmp());
        q.put_slot("acme", &report("2026-12-02T10:00:00.000Z", 100));
        q.put_slot("acme", &report("2026-12-02T10:00:00.000Z", 300));
        q.put_slot("acme", &report("2026-12-02T10:10:00.000Z", 50));
        assert_eq!(q.pending(), (0, 2));
        let f: SlotFile = serde_json::from_slice(&fs::read(Queue::files(&q.slots, ".json")[0].clone()).unwrap()).unwrap();
        assert_eq!(f.report.active_seconds, 300);
    }

    #[test]
    fn old_screenshots_are_dropped() {
        let q = Queue::new(&tmp());
        let e = crate::capture::Encoded { screen_index: 0, width: 100, height: 100, image: vec![1, 2, 3], thumb: None };
        q.push_shot("acme", &(chrono::Utc::now() - chrono::Duration::hours(30)).to_rfc3339(), &e);
        q.push_shot("acme", &chrono::Utc::now().to_rfc3339(), &e);
        assert_eq!(q.pending().0, 1);
        q.clear();
        assert_eq!(q.pending(), (0, 0));
    }

    #[test]
    fn settings_round_trip_with_defaults() {
        let d = tmp();
        assert_eq!(Settings::load(&d).idle_minutes, 10);
        let s = Settings { workspace: Some("acme".into()), idle_minutes: 5, seen_privacy: true };
        s.save(&d);
        let back = Settings::load(&d);
        assert_eq!(back.workspace.as_deref(), Some("acme"));
        assert_eq!(back.idle_minutes, 5);
    }
}
