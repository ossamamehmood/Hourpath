# Screenshots and monitoring: what a browser can and can't do

## The honest summary

A website **cannot** silently capture someone's desktop, see which apps they use, or count keyboard use in other windows. Browsers forbid it. For teams that need those, HourPath has optional Windows and Mac apps with their own rules (below). Nothing is ever recorded that the workspace hasn't switched on.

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

## The desktop apps (Windows and Mac)

Some things need a native app: screenshots of every screen without a sharing prompt, captures that keep working while you're in other apps, activity levels, app names and idle detection. HourPath for Windows and Mac does these, under the same workspace switches (`desktop/README.md`, `/download`).

| Rule | Implementation |
|---|---|
| Off unless the workspace says so | Each feature follows its own switch: `screenshots_enabled`, `track_activity`, `track_apps`, `track_window_titles` |
| Shown before it starts | After sign-in the app lists exactly what this workspace records, and shows it on the main screen the whole time |
| Only while working | Nothing is recorded while the timer is stopped or paused, and the server rejects data for slots without tracked time |
| Screenshots | Every screen, once in every clock-aligned interval window at a random moment (so each 10-minute block has one), plus one a few seconds after the timer starts. Blank frames (locked screen, protected video) are skipped. WebP, at most 1920 px wide, encrypted at rest like browser captures |
| Activity | Counts of key presses and mouse events per 10-minute slot. The keyboard hook never reads which key. The server works out the percentage and caps it at the tracked time |
| Apps | The app in front, named from its version info ("Google Chrome"). Window titles only if the workspace also allows them; they can include web page titles |
| Idle | After a set time without keyboard or mouse (10 minutes by default), the app asks whether to keep the time, remove it and keep tracking, or remove it and stop |
| Offline | Screenshots (up to 23 hours) and activity (up to 7 days) wait on disk and upload later. The server files late screenshots at the moment they were taken, if there was tracked time then |
| Enforced on the server | Every upload is checked against the workspace settings and the person's tracked time, so a modified app can't collect more |
| Deletion | Deleting a 10-minute block in the Timeline removes its time, screenshots, activity and apps, and the app can't send them back |

### Desktop app limits

- Windows 10 and 11 (64-bit), and macOS 11 or later (Apple silicon and Intel). No Linux build.
- Neither app is code-signed by Microsoft or Apple yet: Windows SmartScreen warns the first time (More info, Run anyway), and macOS asks you to allow it once in System Settings, Privacy & Security (Open Anyway). Signing needs paid certificates.
- On a Mac, screenshots and window titles need the Screen Recording permission. Key and mouse counts come from macOS's own event counters and need no extra permission.
- Activity is a count, not a judgement. Reading, thinking and calls look "inactive". Treat it as context, not a score.
- Apps that run elevated (as administrator) can hide from a normal-user app; their time then shows without an app name.
- Some games and protected video players show black in captures; those frames are skipped.
- Quitting the app from the tray doesn't stop the timer (the timer lives on the server).
