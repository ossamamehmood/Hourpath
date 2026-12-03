//! The app's brain: holds the session, runs the tracking loop, and answers
//! the window's commands. The window only displays what this sends it.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

use crate::api::{Api, ApiError, Me, PollOutcome, Policy, Project};
use crate::platform;
use crate::store::{self, Flush, Queue, Settings};
use crate::tracker::{first_capture_at, next_capture_after, slot_of, SlotAcc};

pub const TICK_SECS: u64 = 2;
const REFRESH_SECS: i64 = 60;
const FLUSH_SECS: i64 = 20;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Waiting {
    pub user_code: String,
    pub url: String,
    pub expires_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdlePrompt {
    pub since: String,
    pub minutes: i64,
}

#[derive(Default)]
struct Inner {
    token: Option<String>,
    me: Option<Me>,
    settings: Settings,
    clock_offset_ms: i64,
    online: bool,
    waiting: Option<Waiting>,
    login_gen: u64,
    acc: Option<SlotAcc>,
    next_shot: Option<DateTime<Utc>>,
    shot_entry: Option<String>,
    last_shot: Option<String>,
    idle: Option<IdlePrompt>,
    last_refresh: i64,
    last_flush: i64,
    notice: Option<String>,
}

/// Everything the window needs to draw itself.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct View {
    phase: &'static str,
    platform: &'static str,
    version: String,
    server: String,
    user: Option<crate::api::User>,
    workspaces: Vec<crate::api::Workspace>,
    workspace: Option<String>,
    running: Option<crate::api::Running>,
    clock_offset_ms: i64,
    online: bool,
    waiting: Option<Waiting>,
    pending_shots: usize,
    pending_slots: usize,
    last_shot: Option<String>,
    recording: Option<Policy>,
    idle: Option<IdlePrompt>,
    idle_minutes: u32,
    seen_privacy: bool,
    notice: Option<String>,
}

pub struct Engine {
    pub app: AppHandle,
    pub api: Api,
    pub dir: PathBuf,
    queue: Queue,
    inner: Mutex<Inner>,
    flushing: AtomicBool,
    started: AtomicU64,
}

fn now_ts() -> i64 {
    Utc::now().timestamp()
}

impl Engine {
    pub fn new(app: AppHandle, api: Api, dir: PathBuf) -> Arc<Engine> {
        let settings = Settings::load(&dir);
        let token = store::load_token();
        Arc::new(Engine {
            queue: Queue::new(&dir),
            app,
            api,
            dir,
            inner: Mutex::new(Inner { token, settings, online: true, ..Default::default() }),
            flushing: AtomicBool::new(false),
            started: AtomicU64::new(0),
        })
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|p| p.into_inner())
    }

    fn token(&self) -> Option<String> {
        self.lock().token.clone()
    }

    pub fn view(&self) -> View {
        let (shots, slots) = self.queue.pending();
        let i = self.lock();
        let me = i.me.as_ref();
        let workspaces = me.map(|m| m.workspaces.clone()).unwrap_or_default();
        let selected = i
            .settings
            .workspace
            .clone()
            .filter(|s| workspaces.iter().any(|w| &w.slug == s && w.can_track))
            .or_else(|| workspaces.iter().find(|w| w.can_track).map(|w| w.slug.clone()));
        let running = me.and_then(|m| m.running.clone());
        let policy_ws = running.as_ref().map(|r| r.workspace_slug.clone()).or(selected.clone());
        let recording = policy_ws.and_then(|s| workspaces.iter().find(|w| w.slug == s).map(|w| w.policy.clone()));
        let phase = if i.token.is_none() {
            if i.waiting.is_some() { "waiting" } else { "signedOut" }
        } else if me.is_none() {
            "loading"
        } else {
            "ready"
        };
        View {
            phase,
            platform: crate::api::platform(),
            version: self.app.package_info().version.to_string(),
            server: self.api.base().to_string(),
            user: me.map(|m| m.user.clone()),
            workspaces,
            workspace: selected,
            running,
            clock_offset_ms: i.clock_offset_ms,
            online: i.online,
            waiting: i.waiting.clone(),
            pending_shots: shots,
            pending_slots: slots,
            last_shot: i.last_shot.clone(),
            recording,
            idle: i.idle.clone(),
            idle_minutes: i.settings.idle_minutes,
            seen_privacy: i.settings.seen_privacy,
            notice: i.notice.clone(),
        }
    }

    pub fn emit(&self) {
        let v = self.view();
        self.update_tray(&v);
        let _ = self.app.emit("state", v);
    }

    fn update_tray(&self, v: &View) {
        if let Some(tray) = self.app.tray_by_id("main") {
            let tip = match &v.running {
                Some(r) if r.paused => "HourPath: timer paused".to_string(),
                Some(r) => format!("HourPath: tracking {}", r.project_name.clone().unwrap_or_else(|| "time".into())),
                None => "HourPath: timer off".to_string(),
            };
            let _ = tray.set_tooltip(Some(tip));
        }
    }

    pub fn show_window(&self) {
        if let Some(w) = self.app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
    }

    /* --------------------------------------------------------------- session */

    fn signed_out(&self, message: Option<&str>) {
        store::clear_token();
        self.queue.clear();
        let mut i = self.lock();
        i.token = None;
        i.me = None;
        i.acc = None;
        i.idle = None;
        i.next_shot = None;
        i.notice = message.map(|s| s.to_string());
        drop(i);
        self.emit();
    }

    async fn adopt_token(&self, token: String) -> Result<(), String> {
        if !store::save_token(&token) {
            log::warn!("couldn't save the token to the credential store; this session won't survive a restart");
        }
        {
            let mut i = self.lock();
            i.token = Some(token);
            i.waiting = None;
            i.notice = None;
        }
        self.refresh().await.map_err(|e| e.to_string())
    }

    /// Pull the latest from the server: who's signed in, policies, the running timer.
    pub async fn refresh(&self) -> Result<(), ApiError> {
        let Some(token) = self.token() else { return Ok(()) };
        let sent = Utc::now();
        match self.api.me(&token).await {
            Ok(me) => {
                let received = Utc::now();
                let mid = sent + (received - sent) / 2;
                let offset = DateTime::parse_from_rfc3339(&me.server_time)
                    .map(|t| (t.with_timezone(&Utc) - mid).num_milliseconds())
                    .unwrap_or(0);
                let mut i = self.lock();
                // The timer changed elsewhere (website, another device): reset the capture schedule.
                let entry = me.running.as_ref().map(|r| r.id.clone());
                if entry != i.shot_entry {
                    i.shot_entry = entry;
                    i.next_shot = None;
                }
                if me.running.is_none() {
                    i.idle = None;
                }
                i.me = Some(me);
                i.clock_offset_ms = offset;
                i.online = true;
                i.last_refresh = now_ts();
                drop(i);
                self.emit();
                Ok(())
            }
            Err(ApiError::Unauthorized) => {
                self.signed_out(Some("You were signed out. Sign in again to keep tracking."));
                Err(ApiError::Unauthorized)
            }
            Err(e) => {
                self.lock().online = false;
                self.emit();
                Err(e)
            }
        }
    }

    pub async fn login_password(&self, email: &str, password: &str) -> Result<(), String> {
        let token = self.api.login(email.trim(), password, &platform::device_name()).await.map_err(|e| e.to_string())?;
        self.adopt_token(token).await
    }

    pub async fn login_browser(self: &Arc<Self>) -> Result<Waiting, String> {
        let code = self.api.start_device(&platform::device_name()).await.map_err(|e| e.to_string())?;
        let waiting = Waiting {
            user_code: code.user_code.clone(),
            url: code.verification_uri_complete.clone(),
            expires_at: (Utc::now() + chrono::Duration::seconds(code.expires_in as i64)).to_rfc3339(),
        };
        let gen = {
            let mut i = self.lock();
            i.login_gen += 1;
            i.waiting = Some(waiting.clone());
            i.notice = None;
            i.login_gen
        };
        self.emit();
        let me = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            let deadline = Utc::now() + chrono::Duration::seconds(code.expires_in as i64);
            let every = Duration::from_secs(code.interval.max(2));
            loop {
                tokio::time::sleep(every).await;
                if me.lock().login_gen != gen || Utc::now() > deadline {
                    break;
                }
                match me.api.poll_device(&code.device_code).await {
                    Ok(PollOutcome::Pending) | Err(_) => continue,
                    Ok(PollOutcome::Expired) => break,
                    Ok(PollOutcome::Approved(token)) => {
                        if me.lock().login_gen == gen {
                            let _ = me.adopt_token(token).await;
                            me.show_window();
                        }
                        return;
                    }
                }
            }
            let mut i = me.lock();
            if i.login_gen == gen {
                i.waiting = None;
                i.notice = Some("That code expired. Start again when you're ready.".into());
                drop(i);
                me.emit();
            }
        });
        Ok(waiting)
    }

    pub fn waiting(&self) -> Option<Waiting> {
        self.lock().waiting.clone()
    }

    pub fn cancel_login(&self) {
        let mut i = self.lock();
        i.login_gen += 1;
        i.waiting = None;
        drop(i);
        self.emit();
    }

    pub async fn logout(&self) {
        // Send what's queued first, then revoke the token on the server.
        if let Some(t) = self.token() {
            self.finish_slot(true);
            let _ = tokio::time::timeout(Duration::from_secs(20), self.queue.flush(&self.api, &t)).await;
            let _ = self.api.logout(&t).await;
        }
        self.signed_out(None);
    }

    /* ------------------------------------------------------------- settings */

    pub fn select_workspace(&self, slug: &str) {
        let mut i = self.lock();
        i.settings.workspace = Some(slug.to_string());
        i.settings.save(&self.dir);
        drop(i);
        self.emit();
    }

    pub fn set_idle_minutes(&self, minutes: u32) {
        let mut i = self.lock();
        i.settings.idle_minutes = minutes.clamp(0, 120);
        i.settings.save(&self.dir);
        drop(i);
        self.emit();
    }

    pub fn ack_privacy(&self) {
        let mut i = self.lock();
        i.settings.seen_privacy = true;
        i.settings.save(&self.dir);
        drop(i);
        self.emit();
    }

    pub fn dismiss_notice(&self) {
        self.lock().notice = None;
        self.emit();
    }

    /* ---------------------------------------------------------------- timer */

    pub async fn projects(&self, ws: &str) -> Result<Vec<Project>, String> {
        let t = self.token().ok_or("Sign in first.")?;
        self.api.projects(&t, ws).await.map_err(|e| e.to_string())
    }

    fn running_ws(&self) -> Option<String> {
        self.lock().me.as_ref().and_then(|m| m.running.as_ref().map(|r| r.workspace_slug.clone()))
    }

    async fn timer(&self, ws: &str, body: serde_json::Value) -> Result<(), String> {
        let t = self.token().ok_or("Sign in first.")?;
        let res = self.api.timer(&t, ws, body).await;
        let _ = self.refresh().await;
        match res {
            Ok(_) => Ok(()),
            Err(ApiError::Offline) => Err("You're offline. The timer lives on the server, so try again once you're connected.".into()),
            Err(e) => Err(e.to_string()),
        }
    }

    pub async fn start(&self, ws: &str, project_id: Option<String>, task_id: Option<String>, description: String) -> Result<(), String> {
        self.timer(
            ws,
            json!({
                "action": "start", "projectId": project_id, "taskId": task_id,
                "description": description, "clientRequestId": uuid::Uuid::new_v4().to_string(), "switch": true,
            }),
        )
        .await
    }

    pub async fn stop(&self) -> Result<(), String> {
        let ws = self.running_ws().ok_or("No timer is running.")?;
        self.finish_slot(true);
        self.timer(&ws, json!({ "action": "stop" })).await
    }

    pub async fn pause(&self, pause: bool) -> Result<(), String> {
        let ws = self.running_ws().ok_or("No timer is running.")?;
        self.timer(&ws, json!({ "action": if pause { "pause" } else { "resume" } })).await
    }

    pub async fn update(&self, project_id: Option<String>, task_id: Option<String>, description: String) -> Result<(), String> {
        let ws = self.running_ws().ok_or("No timer is running.")?;
        self.timer(&ws, json!({ "action": "update", "projectId": project_id, "taskId": task_id, "description": description })).await
    }

    /// The person came back after being idle. keep: count it; discard: drop the
    /// idle time and carry on; stop: drop it and stop.
    pub async fn resolve_idle(&self, choice: &str) -> Result<(), String> {
        let (prompt, running) = {
            let mut i = self.lock();
            (i.idle.take(), i.me.as_ref().and_then(|m| m.running.clone()))
        };
        self.emit();
        let (Some(prompt), Some(r)) = (prompt, running) else { return Ok(()) };
        if choice == "keep" {
            return Ok(());
        }
        // Stop at the moment idling began (in server time).
        let since = DateTime::parse_from_rfc3339(&prompt.since).map_err(|_| "Bad time")?.with_timezone(&Utc);
        let offset = self.lock().clock_offset_ms;
        let end_at = (since + chrono::Duration::milliseconds(offset)).to_rfc3339();
        self.timer(&r.workspace_slug, json!({ "action": "stop", "endAt": end_at })).await?;
        if choice == "discard" {
            self.start(&r.workspace_slug, r.project_id.clone(), r.task_id.clone(), r.description.clone()).await?;
        }
        Ok(())
    }

    /* ----------------------------------------------------------- the loop */

    /// Queue the current slot's report. `close` ends it (timer stopped or slot over).
    fn finish_slot(&self, close: bool) {
        let mut i = self.lock();
        let Some(acc) = i.acc.clone() else { return };
        let policy = i
            .me
            .as_ref()
            .and_then(|m| m.workspaces.iter().find(|w| w.slug == acc.ws).map(|w| w.policy.clone()));
        if close && acc.slot != slot_of(Utc::now()) {
            i.acc = None;
        }
        drop(i);
        if let Some(p) = policy {
            if (p.activity || p.apps) && !acc.is_empty() {
                self.queue.put_slot(&acc.ws, &acc.report(p.apps));
            }
        }
    }

    pub fn start_loop(self: &Arc<Self>) {
        if self.started.swap(1, Ordering::SeqCst) == 1 {
            return;
        }
        platform::start_input_counter();
        let me = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            let _ = me.refresh().await;
            loop {
                tokio::time::sleep(Duration::from_secs(TICK_SECS)).await;
                me.tick().await;
            }
        });
    }

    async fn tick(self: &Arc<Self>) {
        let (keys, mouse) = platform::take_counts();
        let Some(token) = self.token() else { return };
        let now = Utc::now();
        if now.timestamp() - self.lock().last_refresh >= REFRESH_SECS {
            let _ = self.refresh().await;
        }

        let idle_secs = platform::idle_seconds();
        let mut capture: Option<(String, Policy)> = None;
        let mut changed = false;
        {
            let mut i = self.lock();
            let running = i.me.as_ref().and_then(|m| m.running.clone());
            let policy = running
                .as_ref()
                .and_then(|r| i.me.as_ref()?.workspaces.iter().find(|w| w.slug == r.workspace_slug).map(|w| w.policy.clone()));
            let slot = slot_of(now);

            // A new slot (or workspace) starts: queue the finished one.
            if let Some(acc) = i.acc.clone() {
                let ws_now = running.as_ref().map(|r| r.workspace_slug.clone());
                if acc.slot != slot || ws_now.as_deref().is_some_and(|w| w != acc.ws) {
                    let p = i.me.as_ref().and_then(|m| m.workspaces.iter().find(|w| w.slug == acc.ws).map(|w| w.policy.clone()));
                    i.acc = None;
                    if let Some(p) = p {
                        if (p.activity || p.apps) && !acc.is_empty() {
                            self.queue.put_slot(&acc.ws, &acc.report(p.apps));
                        }
                    }
                }
            }

            if let (Some(r), Some(p)) = (running.as_ref(), policy.as_ref()) {
                if !r.paused && i.idle.is_none() {
                    let app = if p.apps { platform::active_app() } else { None };
                    let acc = i.acc.get_or_insert_with(|| SlotAcc::new(&r.workspace_slug, slot));
                    acc.add(TICK_SECS as u32, idle_secs < TICK_SECS + 1, keys, mouse, app, p.window_titles);

                    // Away from the keyboard too long: ask what to do with that time.
                    let limit = i.settings.idle_minutes as u64 * 60;
                    if limit > 0 && idle_secs >= limit {
                        let since = now - chrono::Duration::seconds(idle_secs as i64);
                        i.idle = Some(IdlePrompt { since: since.to_rfc3339(), minutes: (idle_secs / 60) as i64 });
                        changed = true;
                    }

                    if p.screenshots {
                        let mut rng = rand::thread_rng();
                        let w = p.screenshot_interval_min.max(1) as i64 * 60_000;
                        let now_ms = now.timestamp_millis();
                        let at_ms = |ms: i64| DateTime::<Utc>::from_timestamp_millis(ms).unwrap_or(now);
                        match i.next_shot {
                            None => i.next_shot = Some(at_ms(first_capture_at(now_ms, w, &mut rng))),
                            Some(t) if now >= t => {
                                i.next_shot = Some(at_ms(next_capture_after(now_ms, w, &mut rng)));
                                capture = Some((r.workspace_slug.clone(), p.clone()));
                            }
                            _ => {}
                        }
                    }
                }
            } else {
                i.next_shot = None;
            }
        }
        if changed {
            self.show_window();
            self.emit();
        }

        if let Some((ws, _)) = capture {
            let at = now.to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
            let shots = tauri::async_runtime::spawn_blocking(crate::capture::capture_all).await.unwrap_or_default();
            if !shots.is_empty() {
                for s in &shots {
                    self.queue.push_shot(&ws, &at, s);
                }
                self.lock().last_shot = Some(at);
                self.emit();
                self.flush_soon(token.clone());
            }
        }

        if now.timestamp() - self.lock().last_flush >= FLUSH_SECS {
            self.lock().last_flush = now.timestamp();
            // Send the slot in progress too; the server replaces it as it grows.
            self.finish_slot(false);
            self.flush_soon(token);
        }
    }

    fn flush_soon(self: &Arc<Self>, token: String) {
        if self.flushing.swap(true, Ordering::SeqCst) {
            return;
        }
        let me = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            let r = me.queue.flush(&me.api, &token).await;
            me.flushing.store(false, Ordering::SeqCst);
            match r {
                Flush::SignedOut => me.signed_out(Some("You were signed out. Sign in again to keep tracking.")),
                Flush::Paused => {
                    me.lock().online = false;
                    me.emit();
                }
                Flush::Done => {
                    me.lock().online = true;
                    me.emit();
                }
            }
        });
    }

    /// Before quitting: queue the slot in progress so it's sent next time.
    pub fn on_exit(&self) {
        self.finish_slot(false);
    }
}
