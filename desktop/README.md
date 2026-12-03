# HourPath for Windows and Mac

A small tray (Windows) and menu bar (Mac) app that runs the HourPath timer and, only where a workspace has switched them on, takes screenshots of each screen and records activity levels and app names. It talks to the website through the desktop API (`/api/v1`, see `docs/API_DESIGN.md`).

Built with [Tauri 2](https://tauri.app): a Rust core and a React window.

## What lives where

| Path | What it does |
|---|---|
| `src-tauri/src/engine.rs` | Session, the 2-second tracking loop, sign-in flows, timer commands, idle prompt |
| `src-tauri/src/api.rs` | HTTP client for `/api/v1`, plus a live round-trip test |
| `src-tauri/src/tracker.rs` | Per-slot accounting and the random screenshot schedule (pure, tested) |
| `src-tauri/src/capture.rs` | Captures every screen, skips blank frames, encodes WebP under the size limit |
| `src-tauri/src/store.rs` | Token in Windows Credential Manager or the macOS Keychain, settings, offline queue on disk |
| `src-tauri/src/platform/windows.rs` | Key and mouse *counts* via low-level hooks, idle time, the app in front |
| `src-tauri/src/platform/macos.rs` | Key and mouse *counts* from the system's event counters, idle time, the app in front |
| `src/` | The window: sign in, browser approval, timer, what's recorded, idle prompt, settings |
| `src/mock.ts` | A fake backend for previewing screens in a browser (`npm run dev`, then `/?screen=running`) |

## Privacy rules the app follows

- Nothing is recorded unless the timer is running and not paused.
- The app counts key presses. It never reads which key.
- Each workspace decides on screenshots, activity and app names, and the server enforces it again.
- The device token is stored in Windows Credential Manager or the macOS Keychain, never in a plain file. The window's JavaScript never sees it.
- Signing out revokes the token on the server and deletes anything still waiting to upload.

## Develop

```bash
cd desktop
npm install
npm run dev            # the window in a browser with fake data
npx vitest run         # window tests
cd src-tauri && cargo test   # core tests
```

Live API test against a running server (a workspace with tracking switched on):

```bash
HOURPATH_TEST_SERVER=http://localhost:3000 HOURPATH_TEST_EMAIL=you@example.com \
HOURPATH_TEST_PASSWORD=... HOURPATH_TEST_WS=your-workspace cargo test live
```

Run the app against another server with `HOURPATH_SERVER=https://your-preview.vercel.app`.

Tip: if you also build the website on the same machine, set `CARGO_TARGET_DIR` to a folder outside the repo. Next.js otherwise scans the multi-gigabyte Rust build folder and runs out of memory.

## Release

GitHub Actions (`.github/workflows/desktop.yml`) builds and tests every change on Windows and macOS, installs (or mounts) the result and checks it starts. When a build on `main` passes, it publishes the release `desktop-vX.Y.Z` with `HourPath-Setup-x64.exe`, `HourPath-macOS.dmg` and `SHA256SUMS.txt`. Steps are in `docs/DEPLOYMENT.md`. Bump the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` first.

### Automatic updates

The app uses Tauri's updater. CI signs an update package for each platform with the private key in the repository secret `TAURI_SIGNING_PRIVATE_KEY` (no password) and publishes `latest.json` with the release. The matching public key is in `src-tauri/tauri.conf.json` under `plugins.updater`. Keep the private key somewhere safe: if it's lost, generate a new pair with `npx tauri signer generate`, update both, and everyone installs the next version by hand once.

The installers aren't code-signed yet, so Windows SmartScreen shows a warning the first time, and on a Mac you open the app the first time with right-click → Open (or System Settings → Privacy & Security → Open Anyway). Signing needs a certificate; see `docs/KNOWN_LIMITATIONS.md`.
