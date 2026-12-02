# Screenshots and monitoring: what a browser can and can't do

## The honest summary

A website **cannot** silently capture someone's desktop, see which apps they use, or record keystrokes in other windows. Browsers forbid it, and HourPath doesn't try.

What a website **can** do is ask the person to share a screen, window or tab using the browser's Screen Capture API (`navigator.mediaDevices.getDisplayMedia`). HourPath uses exactly that, with these rules.

## How HourPath's optional capture works

| Rule | Implementation |
|---|---|
| Off by default | Workspace setting `screenshots_enabled = false` |
| Admin turns it on | Settings → Screen capture; everyone who tracks time gets a notification |
| Person chooses to start | "Share screen" → consent dialog explaining what's captured → the browser's own picker |
| Visible while active | The browser shows its sharing indicator; HourPath shows a red "Screen capture is on" bar |
| Only while working | A frame is sent every N minutes (2–60) **only while that person's timer runs and isn't paused**. The server rejects uploads otherwise |
| Rate-limited | Server refuses a capture sooner than the interval allows, plus 40/hour per person |
| Stop any time | "Stop sharing", the browser's stop button, closing the tab |
| Nothing else recorded | No keystrokes, clicks, typed text, audio, clipboard, URLs or app names |
| Private storage | JPEG/WebP (checked by magic bytes), ≤ 600KB, downscaled to 1280px, **encrypted with AES-256-GCM** before storage in Postgres; key only in Vercel env |
| Who can see | The person captured and workspace owners/admins |
| Retention | Workspace setting (1–365 days); expired captures deleted on upload and by a daily job |
| Deletion | The captured person can delete their own captures at any time |

## Browser limits to know

- **Permission every session.** Browsers require a fresh user gesture and picker each time sharing starts; it can't be pre-authorised or resumed after reload.
- **Not on phones.** Mobile browsers don't support `getDisplayMedia`; the control is hidden there.
- **Background tabs.** Browsers may throttle timers in hidden tabs. At 2–60 minute intervals this mostly delays a capture slightly; it can't be guaranteed to the second.
- **What gets captured depends on the choice.** If the person shares one tab, only that tab is captured.
- **Safari and Firefox** support screen sharing, but picker options differ (Firefox doesn't offer "entire screen" on all platforms).

## What would need a desktop companion (not built)

Full-desktop periodic screenshots without a sharing prompt, app/window usage, idle detection across the OS, and keyboard/mouse activity levels all require a native app with OS permissions. That would be a separate, optional product with its own consent flow. It is **out of scope** for this release by design.
