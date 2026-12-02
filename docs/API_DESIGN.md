# API design

HourPath has no public REST API in this release. The browser talks to the server through **server actions** (form posts and RPC-style calls, Origin-checked by Next.js) and a few **route handlers** for binary responses.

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

## Errors

| Status | Meaning |
|---|---|
| 401 | Not signed in |
| 403 | Signed in but not allowed, or cross-site request |
| 404 | Not found or not in your workspace (indistinguishable on purpose) |
| 409 | Valid request the current state doesn't allow (e.g. capture while timer stopped) |
| 413 / 415 | Upload too large / not JPEG or WebP |
| 429 | Rate limited |
