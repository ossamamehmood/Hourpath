//! Windows implementation. Low-level input hooks run on their own thread with
//! a message loop; the callbacks only bump two counters and return at once,
//! so typing and the mouse never feel slower.

use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};

use windows::core::{PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HINSTANCE, LPARAM, LRESULT, WPARAM};
use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::SystemInformation::GetTickCount64;
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, GetForegroundWindow, GetMessageW, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
    SetWindowsHookExW, MSG, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_KEYDOWN, WM_LBUTTONDOWN, WM_MBUTTONDOWN, WM_MOUSEHWHEEL,
    WM_MOUSEMOVE, WM_MOUSEWHEEL, WM_RBUTTONDOWN, WM_SYSKEYDOWN, WM_XBUTTONDOWN,
};

static KEYS: AtomicU32 = AtomicU32::new(0);
static MOUSE: AtomicU32 = AtomicU32::new(0);
static LAST_MOVE_MS: AtomicU64 = AtomicU64::new(0);
static STARTED: OnceLock<()> = OnceLock::new();

unsafe extern "system" fn keyboard_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    // Count key-down events only. lparam (which key) is never read.
    if code >= 0 {
        let msg = wparam.0 as u32;
        if msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN {
            KEYS.fetch_add(1, Ordering::Relaxed);
        }
    }
    CallNextHookEx(None, code, wparam, lparam)
}

unsafe extern "system" fn mouse_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 {
        match wparam.0 as u32 {
            WM_LBUTTONDOWN | WM_RBUTTONDOWN | WM_MBUTTONDOWN | WM_XBUTTONDOWN | WM_MOUSEWHEEL | WM_MOUSEHWHEEL => {
                MOUSE.fetch_add(1, Ordering::Relaxed);
            }
            // Movement fires hundreds of times a second; count at most 4 a second.
            WM_MOUSEMOVE => {
                let now = GetTickCount64();
                let last = LAST_MOVE_MS.load(Ordering::Relaxed);
                if now.saturating_sub(last) >= 250 {
                    LAST_MOVE_MS.store(now, Ordering::Relaxed);
                    MOUSE.fetch_add(1, Ordering::Relaxed);
                }
            }
            _ => {}
        }
    }
    CallNextHookEx(None, code, wparam, lparam)
}

pub fn start_input_counter() {
    if STARTED.set(()).is_err() {
        return;
    }
    std::thread::Builder::new()
        .name("hourpath-input".into())
        .spawn(|| unsafe {
            let module = GetModuleHandleW(PCWSTR::null()).ok().map(|m| HINSTANCE(m.0));
            let kb = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_proc), module, 0);
            let ms = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), module, 0);
            if kb.is_err() || ms.is_err() {
                log::warn!("input hooks unavailable; activity will read as 0");
            }
            // Low-level hooks need a message loop on the thread that set them.
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {}
        })
        .ok();
}

/// Key presses and mouse events since the last call.
pub fn take_counts() -> (u32, u32) {
    (KEYS.swap(0, Ordering::Relaxed), MOUSE.swap(0, Ordering::Relaxed))
}

/// Seconds since the last keyboard or mouse input anywhere on the system.
pub fn idle_seconds() -> u64 {
    unsafe {
        let mut info = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        if !GetLastInputInfo(&mut info).as_bool() {
            return 0;
        }
        // Both are milliseconds since boot; GetTickCount wraps at 49 days, so compare 32-bit.
        let now = (GetTickCount64() & 0xFFFF_FFFF) as u32;
        (now.wrapping_sub(info.dwTime) / 1000) as u64
    }
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// "Google Chrome" rather than "chrome.exe", from the program's own version info.
fn friendly_name(path: &str) -> Option<String> {
    unsafe {
        let wpath = wide(path);
        let size = GetFileVersionInfoSizeW(PCWSTR(wpath.as_ptr()), None);
        if size == 0 {
            return None;
        }
        let mut buf = vec![0u8; size as usize];
        GetFileVersionInfoW(PCWSTR(wpath.as_ptr()), None, size, buf.as_mut_ptr() as *mut c_void).ok()?;
        let mut ptr: *mut c_void = std::ptr::null_mut();
        let mut len: u32 = 0;
        let q = wide("\\VarFileInfo\\Translation");
        if !VerQueryValueW(buf.as_ptr() as *const c_void, PCWSTR(q.as_ptr()), &mut ptr, &mut len).as_bool() || len < 4 {
            return None;
        }
        let lang = *(ptr as *const u16);
        let cp = *((ptr as *const u16).add(1));
        let q = wide(&format!("\\StringFileInfo\\{lang:04x}{cp:04x}\\FileDescription"));
        if !VerQueryValueW(buf.as_ptr() as *const c_void, PCWSTR(q.as_ptr()), &mut ptr, &mut len).as_bool() || len == 0 {
            return None;
        }
        let slice = std::slice::from_raw_parts(ptr as *const u16, len as usize);
        let s = String::from_utf16_lossy(slice).trim_end_matches('\0').trim().to_string();
        if s.is_empty() { None } else { Some(s) }
    }
}

fn names() -> &'static Mutex<HashMap<String, String>> {
    static N: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    N.get_or_init(|| Mutex::new(HashMap::new()))
}

/// The app in front and its window title.
pub fn active_app() -> Option<(String, String)> {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.0.is_null() {
            return None;
        }
        let len = GetWindowTextLengthW(hwnd);
        let mut title = vec![0u16; (len.max(0) as usize) + 1];
        let n = GetWindowTextW(hwnd, &mut title);
        let title = String::from_utf16_lossy(&title[..n.max(0) as usize]);

        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return None;
        }
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = vec![0u16; 1024];
        let mut size = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut size).is_ok();
        let _ = CloseHandle(process);
        if !ok {
            return None;
        }
        let path = String::from_utf16_lossy(&buf[..size as usize]);
        let mut cache = names().lock().ok()?;
        let name = cache
            .entry(path.clone())
            .or_insert_with(|| {
                friendly_name(&path).unwrap_or_else(|| {
                    std::path::Path::new(&path).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default()
                })
            })
            .clone();
        if name.is_empty() {
            return None;
        }
        Some((name, title))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hooks_install_and_counters_reset() {
        start_input_counter();
        start_input_counter(); // second call is a no-op
        std::thread::sleep(std::time::Duration::from_millis(300));
        let _ = take_counts();
        assert_eq!(take_counts(), (0, 0));
    }

    #[test]
    fn idle_time_is_sane() {
        // A CI machine has had no input for a while, but never more than its uptime.
        let idle = idle_seconds();
        let uptime = unsafe { GetTickCount64() } / 1000;
        assert!(idle <= uptime + 1, "idle {idle} > uptime {uptime}");
    }

    #[test]
    fn active_app_never_panics() {
        // There may be no foreground window on a build server; it must just return None.
        if let Some((name, _title)) = active_app() {
            assert!(!name.is_empty());
        }
        let n = crate::platform::device_name();
        assert!(!n.is_empty() && n.len() <= 80);
    }

    #[test]
    fn friendly_names_come_from_version_info() {
        let system = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into());
        let name = friendly_name(&format!("{system}\\explorer.exe"));
        assert!(name.is_some_and(|n| !n.is_empty()));
    }
}
