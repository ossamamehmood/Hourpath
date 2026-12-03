# API design

The browser talks to the server through **server actions** (form posts and RPC-style calls, Origin-checked by Next.js) and a few **route handlers** for binary responses.

## Server actions (`src/app/app/actions.ts`, `src/app/(auth)/actions.ts`)

All return `{ ok, message?, error?, fieldErrors?, data? }`. Each one re-loads the session, workspace membership and role.

| Area | Actions |
|---|---|
| Auth | `signupAction`, `loginAction`, `logoutAction`, `forgotAction`, `resetAction`, `resendVerificationAction`, `acceptInviteAction` |
| Workspace | `createWorkspaceAction`, `updateWorkspaceAction`, `deleteWorkspaceAction` |
| Team | `inviteAction`, `revokeInviteAction`, `updateMemberAction`, `setMemberStatusAction` |
| Clients / projects / tasks | `saveClientAction`, `archiveClientAction`, `saveProjectAction`, `archiveProjectAction`, `saveTaskAction`, `setTaskStatusAction`, `deleteTaskAction` |
| Time | `timerAction(slug, op, payload)` with op = start, switch, stop, pause, resume, update; `saveEntryAction`, `deleteEntryAction`, `continueEntryAction` |
| Timesheets | `submitTimesheetAction`, `reviewTimesheetAction` |
| Client links | `createShareAction`, `revokeShareAction` |
| Captures | `deleteScreenshotAction` |
| Account | `updateProfileAction`, `changePasswordAction`, `signOutEverywhereAction`, `deleteAccountAction` |

Timer start and manual entries carry a `clientRequestId` (UUID). Retrying with the same id returns the original entry.

## Route handlers

| Method & path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | none | Status, environment, commit |
| `POST /api/w/{ws}/captures` | session + same-origin | Upload one capture (multipart `image`, `width`, `height`). 201, or 409 if not allowed right now |
| `GET /api/w/{ws}/captures/{id}` | session + role | Decrypted image, `no-store` |
| `GET /api/w/{ws}/export?format=csv\|pdf&range=…&from=…&to=…&client=…&project=…&member=…&billable=…&group=…` | session | Download report (scoped by role) |
| `GET /api/cron/retention` | `Authorization: Bearer $CRON_SECRET` | Daily cleanup |
| `GET /r/{token}` | token (+ optional password) | Public client report page |
| `GET /device?code=…` | session | Approve or decline a desktop app sign-in |

## Desktop app API (`/api/v1`)

Used by the HourPath desktop app. Bearer tokens only: these endpoints never read the session cookie, send no CORS headers, and return `Cache-Control: no-store`. Errors look like `{ "error": { "code", "message" } }`. The app sends `X-HourPath-Version` so Account → Devices can show which version each computer runs.

### Signing in

| Method & path | Body | Result |
|---|---|---|
| `GET /api/v1` | | `{ name, api: 1 }` compatibility check |
| `POST /api/v1/auth/login` | `{ email, password, deviceName, platform, appVersion? }` | 201 `{ token, deviceId }`, 401 `bad_credentials`, 429 |
| `POST /api/v1/auth/device` | `{ deviceName, platform }` | 201 `{ deviceCode, userCode, verificationUri, verificationUriComplete, expiresIn: 600, interval: 5 }` |
| `POST /api/v1/auth/device/token` | `{ deviceCode, appVersion? }` | 202 pending, 201 `{ status: "approved", token, deviceId }` once, 410 expired or declined |
| `POST /api/v1/auth/logout` | | Revokes this token |

`platform` is `windows`, `macos` or `linux`. Browser approval: the app opens `verificationUriComplete`; the person signs in on the website if needed, checks the device name and code, and approves. Tokens look like `hpd_…` and are sent as `Authorization: Bearer hpd_…`.

### Tracking

| Method & path | Body | Result |
|---|---|---|
| `GET /api/v1/me` | | `{ user, deviceId, workspaces: [{ slug, name, role, canTrack, policy: { screenshots, screenshotIntervalMin, activity, apps, windowTitles } }], running: { id, workspaceSlug, projectId, projectName, projectColor, taskId, description, startedAt, paused, pausedAt, pausedSeconds } \| null, serverTime }` |
| `GET /api/v1/w/{ws}/projects` | | `{ projects: [{ id, name, color, clientName, billable, tasks: [{ id, name }] }] }` |
| `POST /api/v1/w/{ws}/timer` | `{ action: "start", projectId?, taskId?, description?, billable?, clientRequestId, switch? }` | 201 `{ id, duplicate }`; 409 if another timer runs and `switch` isn't set |
| | `{ action: "stop", endAt? }` | `{ stopped, id?, capped? }`. `endAt` (within the last day) stops at that moment, to drop idle time |
| | `{ action: "pause" \| "resume" }` | `{ paused }` / `{ resumed }` |
| | `{ action: "update", projectId?, taskId?, description?, billable? }` | Edits the running entry |
| `POST /api/v1/w/{ws}/activity` | `{ slots: [{ slotStart, activeSeconds, keyboard, mouse, apps?: [{ name, title?, seconds }] }] }` (up to 36) | `{ accepted, skipped }` |
| `POST /api/v1/w/{ws}/screenshots` | multipart `image` (WebP/JPEG ≤ 600 KB), `thumb?` (WebP ≤ 60 KB), `width`, `height`, `screenIndex`, `capturedAt?` | 201 `{ id }`; 403 capture off; 409 no tracked time or too soon; 413; 415 |

Rules the server enforces, whatever the app sends:

- Activity and apps are stored only when the workspace turned them on, only for slots with tracked time, and only as counts. Window titles are dropped unless the workspace allows them. `activeSeconds` is capped at the slot's tracked seconds, and activity % is worked out on the server.
- Sending a slot again replaces it, so an offline queue can retry safely. Slots must be on a 10-minute boundary, in the past and at most 7 days old. A deleted slot can't be sent back.
- Screenshots: at most one capture per screen in each clock-aligned interval window (with a 10-minute interval: one in 9:00-9:10, one in 9:10-9:20). Apps pick a random moment inside each window. Live uploads need a running, unpaused timer; uploads from the offline queue (`capturedAt` up to 24 hours ago) need an entry that covered that moment.
- 1,200 requests per hour per device.

## Errors

| Status | Meaning |
|---|---|
| 401 | Not signed in, or the device token was revoked |
| 403 | Signed in but not allowed, or cross-site request |
| 404 | Not found or not in your workspace (indistinguishable on purpose) |
| 409 | Valid request the current state doesn't allow (e.g. capture while timer stopped) |
| 413 / 415 | Upload too large / not JPEG or WebP |
| 429 | Rate limited |
