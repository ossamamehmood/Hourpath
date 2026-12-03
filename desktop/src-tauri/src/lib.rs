//! HourPath for Windows. See desktop/README.md.

mod api;
mod capture;
mod engine;
mod platform;
mod store;
mod tracker;

use std::sync::Arc;

use serde::Serialize;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, State, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::UpdaterExt;

use engine::{Engine, View, Waiting};

/// The HourPath server. Override with HOURPATH_SERVER for testing against a preview.
pub const DEFAULT_SERVER: &str = "https://hourpath.vercel.app";
const RELEASES_API: &str = "https://api.github.com/repos/ossamamehmood/Hourpath/releases?per_page=20";
pub const RELEASES_PAGE: &str = "https://github.com/ossamamehmood/Hourpath/releases";

type E<'a> = State<'a, Arc<Engine>>;

#[tauri::command]
fn get_state(e: E) -> View {
    e.view()
}

#[tauri::command]
async fn login_password(e: E<'_>, email: String, password: String) -> Result<(), String> {
    if email.trim().is_empty() || password.is_empty() {
        return Err("Enter your email and password.".into());
    }
    e.login_password(&email, &password).await
}

#[tauri::command]
async fn login_browser(e: E<'_>) -> Result<Waiting, String> {
    let w = e.inner().login_browser().await?;
    let _ = e.app.opener().open_url(&w.url, None::<&str>);
    Ok(w)
}

#[tauri::command]
fn open_approval_again(e: E) {
    if let Some(w) = e.waiting() {
        let _ = e.app.opener().open_url(&w.url, None::<&str>);
    }
}

#[tauri::command]
fn cancel_login(e: E) {
    e.cancel_login();
}

#[tauri::command]
async fn logout(e: E<'_>) -> Result<(), String> {
    e.logout().await;
    Ok(())
}

#[tauri::command]
fn select_workspace(e: E, slug: String) {
    e.select_workspace(&slug);
}

#[tauri::command]
async fn list_projects(e: E<'_>, workspace: String) -> Result<Vec<api::Project>, String> {
    e.projects(&workspace).await
}

#[tauri::command]
async fn start_timer(
    e: E<'_>,
    workspace: String,
    project_id: Option<String>,
    task_id: Option<String>,
    description: String,
) -> Result<(), String> {
    e.start(&workspace, project_id, task_id, description).await
}

#[tauri::command]
async fn stop_timer(e: E<'_>) -> Result<(), String> {
    e.stop().await
}

#[tauri::command]
async fn pause_timer(e: E<'_>, pause: bool) -> Result<(), String> {
    e.pause(pause).await
}

#[tauri::command]
async fn update_timer(e: E<'_>, project_id: Option<String>, task_id: Option<String>, description: String) -> Result<(), String> {
    e.update(project_id, task_id, description).await
}

#[tauri::command]
async fn resolve_idle(e: E<'_>, choice: String) -> Result<(), String> {
    e.resolve_idle(&choice).await
}

#[tauri::command]
async fn refresh(e: E<'_>) -> Result<(), String> {
    e.refresh().await.map_err(|x| x.to_string())
}

#[tauri::command]
fn set_idle_minutes(e: E, minutes: u32) {
    e.set_idle_minutes(minutes);
}

#[tauri::command]
fn ack_privacy(e: E) {
    e.ack_privacy();
}

#[tauri::command]
fn dismiss_notice(e: E) {
    e.dismiss_notice();
}

/// Opens a page of the web app (only paths on the HourPath server).
#[tauri::command]
fn open_web(e: E, path: String) {
    let path = if path.starts_with('/') && !path.starts_with("//") { path } else { "/".into() };
    let _ = e.app.opener().open_url(format!("{}{}", e.api.base(), path), None::<&str>);
}

/// macOS: screenshots and window titles need the Screen Recording permission.
#[tauri::command]
fn open_screen_settings(e: E) {
    let _ = e.app.opener().open_url("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture", None::<&str>);
}

#[tauri::command]
fn open_releases(e: E) {
    let _ = e.app.opener().open_url(RELEASES_PAGE, None::<&str>);
}

#[tauri::command]
fn get_autostart(app: tauri::AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: tauri::AppHandle, enabled: bool) -> Result<bool, String> {
    let a = app.autolaunch();
    let r = if enabled { a.enable() } else { a.disable() };
    r.map_err(|e| e.to_string())?;
    Ok(a.is_enabled().unwrap_or(enabled))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInfo {
    current: String,
    latest: Option<String>,
    newer: bool,
    url: String,
    /// True when the update can be downloaded and installed from inside the app.
    automatic: bool,
}

/// Checks the signed update manifest first. If that isn't reachable (or the
/// newest release predates automatic updates), falls back to the release list.
#[tauri::command]
async fn check_update(app: tauri::AppHandle) -> Result<UpdateInfo, String> {
    let current = app.package_info().version.to_string();
    if let Ok(updater) = app.updater() {
        match updater.check().await {
            Ok(Some(u)) => {
                return Ok(UpdateInfo { current, latest: Some(u.version.clone()), newer: true, url: RELEASES_PAGE.to_string(), automatic: true })
            }
            Ok(None) => return Ok(UpdateInfo { latest: Some(current.clone()), current, newer: false, url: RELEASES_PAGE.to_string(), automatic: true }),
            Err(e) => log::warn!("update manifest unavailable: {e}"),
        }
    }
    check_release_list(current).await
}

async fn check_release_list(current: String) -> Result<UpdateInfo, String> {
    #[derive(serde::Deserialize)]
    struct Rel {
        tag_name: String,
        html_url: String,
        draft: bool,
        prerelease: bool,
    }
    let client = reqwest::Client::builder()
        .user_agent(format!("HourPath-Desktop/{current}"))
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;
    let rels: Vec<Rel> = client
        .get(RELEASES_API)
        .send()
        .await
        .map_err(|_| "Couldn't check for updates. Are you online?".to_string())?
        .json()
        .await
        .map_err(|_| "Couldn't read the release list.".to_string())?;
    let latest = rels.into_iter().find(|r| !r.draft && !r.prerelease && r.tag_name.starts_with("desktop-v"));
    let (latest_v, url) = match latest {
        Some(r) => (Some(r.tag_name.trim_start_matches("desktop-v").to_string()), r.html_url),
        None => (None, RELEASES_PAGE.to_string()),
    };
    let newer = latest_v.as_deref().map(|l| version_newer(l, &current)).unwrap_or(false);
    Ok(UpdateInfo { current, latest: latest_v, newer, url, automatic: false })
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgress {
    phase: &'static str,
    downloaded: u64,
    total: Option<u64>,
}

/// Downloads the newest version, checks its signature, installs it and
/// reopens HourPath. The timer lives on the server, so it keeps running.
#[tauri::command]
async fn install_update(app: tauri::AppHandle, e: E<'_>) -> Result<(), String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater
        .check()
        .await
        .map_err(|_| "Couldn't reach the update server. Are you online?".to_string())?
        .ok_or_else(|| "You already have the latest version.".to_string())?;
    let mut downloaded: u64 = 0;
    let progress = app.clone();
    let bytes = update
        .download(
            move |chunk, total| {
                downloaded += chunk as u64;
                let _ = progress.emit("update-progress", UpdateProgress { phase: "downloading", downloaded, total });
            },
            || {},
        )
        .await
        .map_err(|err| {
            log::warn!("update download failed: {err}");
            "The download didn't finish, or its signature didn't match. Nothing was changed. Try again in a moment.".to_string()
        })?;
    let _ = app.emit("update-progress", UpdateProgress { phase: "installing", downloaded: bytes.len() as u64, total: Some(bytes.len() as u64) });
    // Save the current 10-minute block before the app closes.
    e.on_exit();
    // On Windows the installer takes over from here and reopens HourPath.
    update.install(bytes).map_err(|err| {
        log::warn!("update install failed: {err}");
        "The update couldn't be installed. Download it from the website instead.".to_string()
    })?;
    app.restart();
}

fn version_newer(a: &str, b: &str) -> bool {
    let parse = |s: &str| s.split('.').map(|p| p.parse::<u64>().unwrap_or(0)).collect::<Vec<_>>();
    parse(a) > parse(b)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let start_hidden = std::env::args().any(|a| a == "--minimized");
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(e) = app.try_state::<Arc<Engine>>() {
                e.show_window();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--minimized"])))
        .setup(move |app| {
            let server = std::env::var("HOURPATH_SERVER").unwrap_or_else(|_| DEFAULT_SERVER.to_string());
            let version = app.package_info().version.to_string();
            let dir = app.path().app_data_dir().expect("app data dir");
            let engine = Engine::new(app.handle().clone(), api::Api::new(&server, &version), dir);
            app.manage(Arc::clone(&engine));

            let open = MenuItem::with_id(app, "open", "Open HourPath", true, None::<&str>)?;
            let web = MenuItem::with_id(app, "web", "Open the website", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit HourPath", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &web, &quit])?;
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().cloned().expect("icon"))
                .tooltip("HourPath")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, ev| match ev.id().as_ref() {
                    "open" => {
                        if let Some(e) = app.try_state::<Arc<Engine>>() {
                            e.show_window();
                        }
                    }
                    "web" => {
                        if let Some(e) = app.try_state::<Arc<Engine>>() {
                            let _ = app.opener().open_url(format!("{}/app", e.api.base()), None::<&str>);
                        }
                    }
                    "quit" => {
                        if let Some(e) = app.try_state::<Arc<Engine>>() {
                            e.on_exit();
                        }
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                        if let Some(e) = tray.app_handle().try_state::<Arc<Engine>>() {
                            e.show_window();
                        }
                    }
                })
                .build(app)?;

            if start_hidden {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }
            engine.start_loop();
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window keeps HourPath running in the tray, like most trackers.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            login_password,
            login_browser,
            open_approval_again,
            cancel_login,
            logout,
            select_workspace,
            list_projects,
            start_timer,
            stop_timer,
            pause_timer,
            update_timer,
            resolve_idle,
            refresh,
            set_idle_minutes,
            ack_privacy,
            dismiss_notice,
            open_web,
            open_releases,
            open_screen_settings,
            get_autostart,
            set_autostart,
            check_update,
            install_update,
        ])
        .build(tauri::generate_context!())
        .expect("error while building HourPath")
        .run(|_app, _event| {
            // macOS: clicking the Dock icon brings the window back.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                if let Some(e) = _app.try_state::<Arc<Engine>>() {
                    e.show_window();
                }
            }
        });
}

#[cfg(test)]
mod tests {
    #[test]
    fn version_compare() {
        assert!(super::version_newer("1.0.1", "1.0.0"));
        assert!(super::version_newer("1.10.0", "1.9.3"));
        assert!(!super::version_newer("1.0.0", "1.0.0"));
        assert!(!super::version_newer("0.9.9", "1.0.0"));
    }
}
