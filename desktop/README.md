# HourPath for Windows

A small tray app that runs the HourPath timer and, only where a workspace has switched them on, takes screenshots of each screen and records activity levels and app names. It talks to the website through the desktop API (`/api/v1`, see `docs/API_DESIGN.md`).

Built with [Tauri 2](https://tauri.app): a Rust core and a React window.

## What lives where

| Path | What it does |
|---|---|
| `src-tauri/src/engine.rs` | Session, the 2-second tracking loop, sign-in flows, timer commands, idle prompt |
| `src-tauri/src/api.rs` | HTTP client for `/api/v1`, plus a live round-trip test |
| `src-tauri/src/tracker.rs` | Per-slot accounting and the random screenshot schedule (pure, tested) |
| `src-tauri/src/capture.rs` | Captures every screen, skips blank frames, encodes WebP under the size limit |
| `src-tauri/src/store.rs` | Token in Windows Credential Manager, settings, offline queue on disk |
| `src-tauri/src/platform/windows.rs` | Key and mouse *counts* via low-level hooks, idle time, the app in front |
| `src/` | The window: sign in, browser approval, timer, what's recorded, idle prompt, settings |
| `src/mock.ts` | A fake backend for previewing screens in a browser (`npm run dev`, then `/?screen=running`) |

## Privacy rules the app follows

- Nothing is recorded unless the timer is running and not paused.
- The keyboard hook counts key presses. It never reads which key.
- Each workspace decides on screenshots, activity and app names, and the server enforces it again.
- The device token is stored in Windows Credential Manager, never in a plain file. The window's JavaScript never sees it.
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

GitHub Actions (`.github/workflows/desktop.yml`) builds and tests every change on Windows, installs the result silently and checks it starts. Publishing a GitHub release tagged `desktop-vX.Y.Z` (or pushing that tag) attaches `HourPath-Setup-x64.exe` and `SHA256SUMS.txt` to it. Steps are in `docs/DEPLOYMENT.md`. Bump the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` first.

The installer isn't code-signed yet, so Windows SmartScreen shows a warning the first time. Signing needs a certificate; see `docs/KNOWN_LIMITATIONS.md`.
