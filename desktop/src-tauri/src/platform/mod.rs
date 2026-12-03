//! Operating-system hooks: input counts, idle time and the app in front.
//!
//! Privacy: only *counts* of key presses and mouse events are kept. The
//! keyboard hook never reads which key was pressed (no virtual-key code,
//! no characters), and nothing is logged anywhere.

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use self::windows::{active_app, idle_seconds, start_input_counter, take_counts};

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
pub use self::macos::{active_app, idle_seconds, start_input_counter, take_counts};

#[cfg(not(any(windows, target_os = "macos")))]
mod fallback {
    /// Not available off Windows; the tracker then records time only.
    pub fn start_input_counter() {}
    pub fn take_counts() -> (u32, u32) {
        (0, 0)
    }
    pub fn idle_seconds() -> u64 {
        0
    }
    pub fn active_app() -> Option<(String, String)> {
        None
    }
}
#[cfg(not(any(windows, target_os = "macos")))]
pub use fallback::{active_app, idle_seconds, start_input_counter, take_counts};

/// A readable name for this computer, shown in Account → Desktop apps.
pub fn device_name() -> String {
    #[cfg(target_os = "macos")]
    if let Some(n) = macos::computer_name() {
        return n.chars().take(80).collect();
    }
    let raw = std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")).unwrap_or_default();
    let name = raw.trim();
    if name.is_empty() {
        match std::env::consts::OS {
            "windows" => "Windows PC".into(),
            "macos" => "Mac".into(),
            _ => "Linux computer".into(),
        }
    } else {
        name.chars().take(80).collect()
    }
}
