//! Client for the HourPath desktop API (/api/v1). See docs/API_DESIGN.md.
//!
//! All network calls happen here, in Rust. The window's JavaScript never
//! sees the device token.

use serde::{Deserialize, Serialize};
use serde_json::json;
use std::time::Duration;

#[derive(Debug, thiserror::Error)]
pub enum ApiError {
    /// The token is missing, revoked or the account is gone. Sign in again.
    #[error("Your sign-in has ended. Sign in again.")]
    Unauthorized,
    /// No connection, DNS failure, timeout or a 5xx. Worth retrying later.
    #[error("Can't reach HourPath right now.")]
    Offline,
    /// The server understood and said no (4xx). Not worth retrying as is.
    #[error("{message}")]
    Rejected { status: u16, code: String, message: String },
    #[error("Too many requests. Try again in a minute.")]
    RateLimited,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Policy {
    pub screenshots: bool,
    pub screenshot_interval_min: u32,
    pub activity: bool,
    pub apps: bool,
    pub window_titles: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub id: String,
    pub slug: String,
    pub name: String,
    pub role: String,
    pub can_track: bool,
    pub policy: Policy,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct User {
    pub id: String,
    pub name: String,
    pub email: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Running {
    pub id: String,
    pub workspace_slug: String,
    pub project_id: Option<String>,
    pub project_name: Option<String>,
    pub project_color: Option<String>,
    pub task_id: Option<String>,
    pub description: String,
    pub started_at: String,
    pub paused: bool,
    #[serde(default)]
    pub paused_at: Option<String>,
    pub paused_seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Me {
    pub user: User,
    pub device_id: String,
    pub workspaces: Vec<Workspace>,
    pub running: Option<Running>,
    pub server_time: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub color: String,
    pub client_name: Option<String>,
    pub billable: bool,
    pub tasks: Vec<Task>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCode {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub verification_uri_complete: String,
    pub expires_in: u64,
    pub interval: u64,
}

pub enum PollOutcome {
    Pending,
    Expired,
    Approved(String),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppSeconds {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub seconds: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SlotReport {
    pub slot_start: String,
    pub active_seconds: u32,
    pub keyboard: u32,
    pub mouse: u32,
    pub apps: Vec<AppSeconds>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct RecordResult {
    pub accepted: u32,
    pub skipped: u32,
}

pub struct Shot<'a> {
    pub image: &'a [u8],
    pub thumb: Option<&'a [u8]>,
    pub width: u32,
    pub height: u32,
    pub screen_index: u32,
    pub captured_at: &'a str,
}

#[derive(Deserialize)]
struct ErrBody {
    error: ErrInner,
}
#[derive(Deserialize)]
struct ErrInner {
    code: String,
    message: String,
}

#[derive(Clone)]
pub struct Api {
    base: String,
    http: reqwest::Client,
    version: String,
}

impl Api {
    pub fn new(base: &str, version: &str) -> Self {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(45))
            .user_agent(format!("HourPath-Desktop/{version} ({})", std::env::consts::OS))
            .build()
            .expect("http client");
        Api { base: base.trim_end_matches('/').to_string(), http, version: version.to_string() }
    }

    pub fn base(&self) -> &str {
        &self.base
    }

    fn url(&self, path: &str) -> String {
        format!("{}{}", self.base, path)
    }

    fn req(&self, method: reqwest::Method, path: &str, token: Option<&str>) -> reqwest::RequestBuilder {
        let mut r = self.http.request(method, self.url(path)).header("x-hourpath-version", &self.version);
        if let Some(t) = token {
            r = r.bearer_auth(t);
        }
        r
    }

    async fn send(rb: reqwest::RequestBuilder) -> Result<reqwest::Response, ApiError> {
        let res = rb.send().await.map_err(|_| ApiError::Offline)?;
        let status = res.status().as_u16();
        match status {
            200..=299 => Ok(res),
            401 => Err(ApiError::Unauthorized),
            429 => Err(ApiError::RateLimited),
            500..=599 => Err(ApiError::Offline),
            _ => {
                let (code, message) = match res.json::<ErrBody>().await {
                    Ok(b) => (b.error.code, b.error.message),
                    Err(_) => ("rejected".into(), format!("The server said no ({status}).")),
                };
                Err(ApiError::Rejected { status, code, message })
            }
        }
    }

    async fn json<T: for<'de> Deserialize<'de>>(rb: reqwest::RequestBuilder) -> Result<T, ApiError> {
        Self::send(rb).await?.json::<T>().await.map_err(|_| ApiError::Offline)
    }

    /// Email and password sign-in. A wrong password comes back as Rejected (401 is mapped there).
    pub async fn login(&self, email: &str, password: &str, device_name: &str) -> Result<String, ApiError> {
        #[derive(Deserialize)]
        struct R {
            token: String,
        }
        let rb = self.req(reqwest::Method::POST, "/api/v1/auth/login", None).json(&json!({
            "email": email, "password": password, "deviceName": device_name,
            "platform": platform(), "appVersion": self.version,
        }));
        // 401 here means wrong credentials, not an ended session.
        let res = rb.send().await.map_err(|_| ApiError::Offline)?;
        match res.status().as_u16() {
            200..=299 => res.json::<R>().await.map(|r| r.token).map_err(|_| ApiError::Offline),
            401 => Err(ApiError::Rejected {
                status: 401,
                code: "bad_credentials".into(),
                message: "That email and password don't match an account.".into(),
            }),
            429 => Err(ApiError::RateLimited),
            500..=599 => Err(ApiError::Offline),
            s => {
                let (code, message) = match res.json::<ErrBody>().await {
                    Ok(b) => (b.error.code, b.error.message),
                    Err(_) => ("rejected".into(), format!("Sign-in failed ({s}).")),
                };
                Err(ApiError::Rejected { status: s, code, message })
            }
        }
    }

    pub async fn start_device(&self, device_name: &str) -> Result<DeviceCode, ApiError> {
        Self::json(
            self.req(reqwest::Method::POST, "/api/v1/auth/device", None)
                .json(&json!({ "deviceName": device_name, "platform": platform() })),
        )
        .await
    }

    pub async fn poll_device(&self, device_code: &str) -> Result<PollOutcome, ApiError> {
        let res = self
            .req(reqwest::Method::POST, "/api/v1/auth/device/token", None)
            .json(&json!({ "deviceCode": device_code, "appVersion": self.version }))
            .send()
            .await
            .map_err(|_| ApiError::Offline)?;
        match res.status().as_u16() {
            202 => Ok(PollOutcome::Pending),
            410 => Ok(PollOutcome::Expired),
            200 | 201 => {
                #[derive(Deserialize)]
                struct R {
                    token: String,
                }
                let r = res.json::<R>().await.map_err(|_| ApiError::Offline)?;
                Ok(PollOutcome::Approved(r.token))
            }
            429 => Err(ApiError::RateLimited),
            _ => Err(ApiError::Offline),
        }
    }

    pub async fn logout(&self, token: &str) -> Result<(), ApiError> {
        Self::send(self.req(reqwest::Method::POST, "/api/v1/auth/logout", Some(token))).await.map(|_| ())
    }

    pub async fn me(&self, token: &str) -> Result<Me, ApiError> {
        Self::json(self.req(reqwest::Method::GET, "/api/v1/me", Some(token))).await
    }

    pub async fn projects(&self, token: &str, ws: &str) -> Result<Vec<Project>, ApiError> {
        #[derive(Deserialize)]
        struct R {
            projects: Vec<Project>,
        }
        let r: R = Self::json(self.req(reqwest::Method::GET, &format!("/api/v1/w/{}/projects", enc(ws)), Some(token))).await?;
        Ok(r.projects)
    }

    pub async fn timer(&self, token: &str, ws: &str, body: serde_json::Value) -> Result<serde_json::Value, ApiError> {
        Self::json(self.req(reqwest::Method::POST, &format!("/api/v1/w/{}/timer", enc(ws)), Some(token)).json(&body)).await
    }

    pub async fn activity(&self, token: &str, ws: &str, slots: &[SlotReport]) -> Result<RecordResult, ApiError> {
        Self::json(
            self.req(reqwest::Method::POST, &format!("/api/v1/w/{}/activity", enc(ws)), Some(token))
                .json(&json!({ "slots": slots })),
        )
        .await
    }

    pub async fn screenshot(&self, token: &str, ws: &str, shot: Shot<'_>) -> Result<(), ApiError> {
        use reqwest::multipart::{Form, Part};
        let mut form = Form::new()
            .part("image", Part::bytes(shot.image.to_vec()).file_name("screen.webp").mime_str("image/webp").unwrap())
            .text("width", shot.width.to_string())
            .text("height", shot.height.to_string())
            .text("screenIndex", shot.screen_index.to_string())
            .text("capturedAt", shot.captured_at.to_string());
        if let Some(t) = shot.thumb {
            form = form.part("thumb", Part::bytes(t.to_vec()).file_name("thumb.webp").mime_str("image/webp").unwrap());
        }
        Self::send(
            self.req(reqwest::Method::POST, &format!("/api/v1/w/{}/screenshots", enc(ws)), Some(token)).multipart(form),
        )
        .await
        .map(|_| ())
    }
}

pub fn platform() -> &'static str {
    match std::env::consts::OS {
        "windows" => "windows",
        "macos" => "macos",
        _ => "linux",
    }
}

/// Workspace slugs are [a-z0-9-], but encode anyway so a bad value can't change the path.
fn enc(s: &str) -> String {
    s.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').collect()
}

/// Runs the real client against a real server. Skipped unless these are set:
/// HOURPATH_TEST_SERVER, HOURPATH_TEST_EMAIL, HOURPATH_TEST_PASSWORD, HOURPATH_TEST_WS
/// (a workspace with screenshots, activity and apps switched on).
#[cfg(test)]
mod live {
    use super::*;

    fn env(k: &str) -> Option<String> {
        std::env::var(k).ok().filter(|v| !v.is_empty())
    }

    #[tokio::test]
    async fn full_round_trip_against_a_server() {
        let (Some(server), Some(email), Some(password), Some(ws)) =
            (env("HOURPATH_TEST_SERVER"), env("HOURPATH_TEST_EMAIL"), env("HOURPATH_TEST_PASSWORD"), env("HOURPATH_TEST_WS"))
        else {
            eprintln!("skipped: HOURPATH_TEST_* not set");
            return;
        };
        let api = Api::new(&server, "1.0.0-test");

        // Wrong password is a clear rejection, not "signed out".
        match api.login(&email, "definitely-wrong-pw", "Test rig").await {
            Err(ApiError::Rejected { code, .. }) => assert_eq!(code, "bad_credentials"),
            other => panic!("expected bad_credentials, got {:?}", other.err()),
        }
        let token = api.login(&email, &password, "Test rig").await.expect("login");
        let me = api.me(&token).await.expect("me");
        assert_eq!(me.user.email, email.to_lowercase());
        let w = me.workspaces.iter().find(|w| w.slug == ws).expect("workspace in /me");
        assert!(w.policy.screenshots && w.policy.activity && w.policy.apps, "turn tracking on for {ws}");

        // Browser approval starts and waits.
        let code = api.start_device("Test rig").await.expect("device code");
        assert!(code.verification_uri_complete.contains("/device?code="));
        assert!(matches!(api.poll_device(&code.device_code).await, Ok(PollOutcome::Pending)));

        let projects = api.projects(&token, &ws).await.expect("projects");
        let pid = projects.first().map(|p| p.id.clone());
        if let Some(old) = &me.running {
            api.timer(&token, &old.workspace_slug, json!({ "action": "stop" })).await.expect("stop old");
        }
        api.timer(&token, &ws, json!({ "action": "start", "projectId": pid, "description": "Desktop client test",
            "clientRequestId": uuid::Uuid::new_v4().to_string(), "switch": true }))
            .await
            .expect("start");
        let running = api.me(&token).await.unwrap().running.expect("running");
        assert_eq!(running.description, "Desktop client test");

        api.timer(&token, &ws, json!({ "action": "pause" })).await.expect("pause");
        let paused = api.me(&token).await.unwrap().running.unwrap();
        assert!(paused.paused && paused.paused_at.is_some());
        api.timer(&token, &ws, json!({ "action": "resume" })).await.expect("resume");

        // Activity for the slot in progress.
        tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        let mut acc = crate::tracker::SlotAcc::new(&ws, crate::tracker::slot_of(chrono::Utc::now()));
        acc.add(2, true, 12, 30, Some(("Figma".into(), "Homepage".into())), false);
        let r = api.activity(&token, &ws, &[acc.report(true)]).await.expect("activity");
        assert_eq!((r.accepted, r.skipped), (1, 0));

        // A real encoded screenshot from the capture pipeline.
        let img = image::RgbaImage::from_fn(2560, 1440, |x, y| {
            let v = ((x / 7 + y / 5) % 255) as u8;
            image::Rgba([v, 255 - v, (v / 2) + 40, 255])
        });
        let e = crate::capture::encode(&img, 0).expect("encode");
        let at = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
        api.screenshot(&token, &ws, Shot { image: &e.image, thumb: e.thumb.as_deref(), width: e.width, height: e.height, screen_index: 0, captured_at: &at })
            .await
            .expect("screenshot");
        // Same screen again right away is refused as too soon.
        let again = api
            .screenshot(&token, &ws, Shot { image: &e.image, thumb: None, width: e.width, height: e.height, screen_index: 0, captured_at: &at })
            .await;
        assert!(matches!(again, Err(ApiError::Rejected { status: 409, .. })));

        // Stopping at an earlier time drops "idle" time.
        let end = (chrono::Utc::now() - chrono::Duration::seconds(1)).to_rfc3339();
        let stop = api.timer(&token, &ws, json!({ "action": "stop", "endAt": end })).await.expect("stop");
        assert_eq!(stop["stopped"], true);

        api.logout(&token).await.expect("logout");
        assert!(matches!(api.me(&token).await, Err(ApiError::Unauthorized)));
    }
}
