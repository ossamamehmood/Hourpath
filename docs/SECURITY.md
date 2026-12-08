# Security

## Tenant isolation

- Every tenant row has `workspace_id`; composite foreign keys stop cross-workspace references.
- Postgres **Row Level Security** is enabled and forced on all tenant tables; each request transaction runs as the non-privileged `hourpath_app` role with `hp.workspace_ids` set to the user's active memberships.
- Application code also scopes every query by workspace and checks role permissions. Tests prove a user's hand-written query can't read or write another workspace (`tests/unit/core.test.ts`).
- IDOR: object ids are always looked up together with the workspace and, where relevant, the owner. Not-found and forbidden look the same to outsiders.

## Authentication

- Passwords: scrypt (N=16384, r=8, p=1, 64-byte key, random salt), constant-time compare, dummy work for unknown emails.
- Sessions: 32-byte random token in an `HttpOnly; Secure; SameSite=Lax` `__Host-` cookie; only its SHA-256 is stored; 30-day sliding expiry; revoked on password reset or change; "sign out other devices".
- Email tokens (verify 24h, reset 1h): random, hashed, single use; issuing a new one invalidates the old.
- Reset and login responses don't reveal whether an account exists.
- Desktop app tokens: `hpd_` plus 32 random bytes, only the SHA-256 stored, bearer-only (the `/api/v1` endpoints never read cookies, so they can't be reached by CSRF, and send no CORS headers). They don't expire on their own so a tracker can run offline for weeks, but are revoked from Account → Devices, by signing out in the app, by a password reset, or by deleting the account. Password sign-in in the app shares the website's login rate limits.
- Browser approval for the desktop app: a secret 32-byte device code (hashed) plus a short code for people (8 characters from an alphabet without look-alikes) that expires in 10 minutes. Approval needs a signed-in browser session and shows the device name, and the code is spent the moment a token is issued, so it can't be used twice. Declining burns it.

## Authorization

Role matrix in `src/lib/roles.ts`, enforced in services (`assertCan`). The UI only hides controls; it is never trusted.

Client viewers (1.7) are scoped to one client in every query: the portal, the client timesheet, slots and slot comments only ever read time on projects whose `client_id` is theirs. Slots are rebuilt from those entries alone, so a slot that mixes two clients shows only this client's seconds. Screenshots reach a client viewer only when the workspace's "client viewers see screenshots and activity" setting is on and the capture was taken while one of their projects' timers ran; activity and apps follow the same setting, and amounts follow "client viewers see amounts". Clients can approve a week or ask for changes and comment on slots or ask for one to be removed; only the person who tracked the slot or a manager can act on a removal request.

Invitations (2.3) can be joined in two ways: the emailed link, which proves the mailbox, or from inside the app, which only lists and accepts invitations addressed to the signed-in person's confirmed email. Roles are never self-chosen. Only the owner can transfer ownership, and never to a client viewer.

Invoices (2.0) are created and changed only by roles with `invoices.manage` (owner, admin, manager). Client viewers read their own client's issued invoices, and only while the workspace shares amounts; drafts are never shown to them. The workspace JSON export is limited to `workspace.manage` and leaves out password hashes, link tokens, sealed tokens and screenshot images. Email copies of notifications are sent after the request commits, from a system context, once per notification; nothing is emailed until `RESEND_API_KEY` is set.

The service worker (`public/sw.js`, 2.1) never caches pages or API responses: pages always come from the network and fall back to a static offline page. Only versioned static files (`/_next/static`, fonts, brand icons) and the offline page are cached, so no workspace data is ever stored on a device. It is not registered on localhost.

## Input, CSRF, XSS

- All inputs validated with Zod on the server.
- Server actions: POST-only, Next.js Origin/Host check, SameSite cookies. Route handlers that change state check same-origin explicitly.
- Bound server-action arguments are treated as untrusted (they round-trip through the browser). The share-link unlock action validates the token's format before using it, which closes an open redirect found in the December 2026 review.
- React escapes output; no `dangerouslySetInnerHTML` except the static theme script.
- CSV export neutralises formula injection (`=`, `+`, `-`, `@`).
- Uploads checked by magic bytes, size, dimensions.

## Rate limiting

Postgres-backed fixed windows: sign-up 8/h per IP; login 10/15min per account and 30/15min per IP; password reset 4/h per account and 10/h per IP; verification resend 5/h; invitations 30/h and 100/day per person (and only after the inviter confirms their email); backups 10/h and restores 10/h per person; share-link password 10/15min per IP and 60/h per link; captures 40/h; desktop code requests 20/h per IP, approvals 20/h per person, API calls 1,200/h per device.

## Client links

256-bit random tokens. Lookups use only the SHA-256 hash. Since 1.4 a copy of the token is also kept encrypted (AES-256-GCM with the server key, bound to the workspace and token hash) so link managers can use Copy link; it is never sent to anyone without `share.manage`; optional scrypt password with an 8-hour, path-scoped unlock cookie; expiry; revocation; access log (hashed IP, user agent, outcome); `noindex` meta and `X-Robots-Tag`, `no-store`, `no-referrer`; queries bound to the link's workspace, client/project and dates only. `robots.txt` deliberately allows `/r/` so crawlers read the noindex instead of listing a bare URL. A visitor whose lookups of links that don't exist (pages or screenshots) reach 20 in 10 minutes gets "not found" for every link until the window ends. Link previews and crawlers are shown the report (generic title only in metadata) but don't count as visitors.

## Sensitive data

- Screenshots encrypted with AES-256-GCM (key `SCREENSHOT_ENCRYPTION_KEY`, workspace+id as authenticated data).
- IP addresses stored only as HMAC hashes (`AUTH_SECRET`).
- Rates hidden from roles without `rates.view`, including in exports.
- Secrets live only in Vercel environment variables (sensitive type). Nothing secret is prefixed `NEXT_PUBLIC_`.

## Headers

- `Content-Security-Policy`: `default-src 'self'`, no third-party scripts, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `upgrade-insecure-requests` on Vercel. `script-src` allows `'unsafe-inline'` because Next.js streams inline bootstrap scripts and the theme script runs before paint; moving to per-request nonces would make every page dynamic. Previews also allow `https://vercel.live` for the Vercel toolbar.
- `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, HSTS with preload, and a `Permissions-Policy` allowing only same-origin display capture. `X-Powered-By` is removed.

## Health endpoint

`/api/health` reports whether the database is reachable, whether queries run as the restricted `hourpath_app` role, and whether the schema exists. It never returns connection details (an end-to-end test checks this).

## Cron

`/api/cron/retention` requires `Authorization: Bearer $CRON_SECRET`, compared in constant time.

## Tests

`tests/e2e/security.spec.ts` checks the header baseline on public pages, that cron and workspace APIs refuse anonymous and cross-site callers, that unknown share links reveal nothing, and that health output has no secrets. The main journey test fails on any CSP violation. CI also runs `npm audit` for the website and the desktop window, `cargo audit` for the desktop app's Rust crates, and CodeQL code scanning (`security-extended` queries for TypeScript and for the workflows) on every pull request and weekly. Dependabot proposes updates weekly for all three (website npm, desktop npm, desktop Cargo) and monthly for GitHub Actions.

## Audit log

Sign-ins (success and failure), password changes and resets, invitations, role changes, access removal, client/project changes, edits to other people's time, timesheet decisions, client links (create, revoke, view), capture policy changes, capture deletions, exports, workspace and account deletion.

## Retention and deletion

- Daily cron removes expired captures, sessions, tokens, rate-limit rows and access logs older than a year.
- Workspace deletion cascades every tenant table.
- Account deletion removes personal data and sessions; shared-workspace time remains attributed to "Deleted user".

## Workspace backups (3.0)

Owners and admins can download an encrypted `.hourpath` file of the whole workspace (Settings → Backup and your data).

- **Only this server can open it.** AES-256-GCM with a key that never leaves the server and isn't in the file: `BACKUP_ENCRYPTION_KEY` (32 bytes, base64) when set, otherwise derived from `SCREENSHOT_ENCRYPTION_KEY` with HKDF (`info = workspace-backup-v1`). Changing that key makes older backups unreadable.
- **Tamper-proof.** The readable header (format, backup id, workspace name, date, key fingerprint) is the GCM additional data, so editing any byte, including the header, is refused. Files made by another server get a clear "different server" message from the key fingerprint.
- **Only the right person can restore it.** The person restoring must have a confirmed email that was an owner or admin in the backup. A backup can't be restored while its workspace still exists. The restore builds a new workspace with new IDs; everyone else comes back with their old role but no access until the owner restores it; people without an account keep their name on their time as non-sign-in "former members".
- **Safe to parse.** Uploads are capped at 4 MB, decompression at 200 MB (no gzip bombs), and the restore runs in one transaction, so a failure changes nothing. Time that would overlap a person's existing time is skipped, not duplicated.
- Left out: screenshot images, activity samples, passwords, sessions, device tokens, link tokens and share links.

## Security audit (3.0)

Reviewed every route handler, server action, service query and header. Findings and fixes:

| Area | Finding | Fix |
|---|---|---|
| Sign-in redirects | `?next=` accepted `/\evil.com` and `/<tab>/evil.com`, which browsers turn into another site (open redirect) | One `safeNext` that parses the URL and requires the same origin, used by sign-in, sign-up and the login page |
| Invitations | No limit on invitation emails, so a throwaway account could send many emails from HourPath's address (spam, and Gmail's daily cap is shared by everyone) | Confirmed email required to invite; 30 an hour and 100 a day per person |
| Secrets | IP hashing fell back to a built-in key if `AUTH_SECRET` was missing | Production now refuses to run that code without `AUTH_SECRET` |
| SQL | Checked every query that builds SQL text | All dynamic parts are constants from code; user input is always a bound parameter |
| Routes | Checked every `POST`/`DELETE` | Cookie-authenticated routes check `Origin`; desktop API uses bearer tokens only and sends no CORS headers; cron uses a constant-time secret check |
| Uploads | Avatars, captures and backups | Size caps, magic-byte sniffing for images, `nosniff`, no SVG |
| Dependencies | `npm audit` | 0 known vulnerabilities |

Accepted, documented risks: `script-src 'unsafe-inline'` (Next.js inline bootstrap), sign-up says when an email is already registered (rate limited), and no 2FA yet.

## Database backups

Neon keeps point-in-time history for the database (window depends on the Neon plan; the free plan's window is short). For stronger protection: upgrade the Neon plan for longer restore windows, and export reports regularly. Restores are done from the Neon console by branching from a timestamp.

## Known gaps

See `KNOWN_LIMITATIONS.md` (no 2FA/SSO yet, CSP allows inline scripts, email deliverability depends on a verified domain).

## Desktop app (Windows and Mac)

- The device token lives in Windows Credential Manager or the macOS Keychain, and every network call is made from Rust. The window's JavaScript never sees the token, and the window may only call the app's own commands (Tauri capability `core:default`, strict CSP, frozen prototypes).
- Links the window can open are limited to pages on the HourPath server and the GitHub releases page.
- Key presses are counted (a low-level hook on Windows, the system's event counters on Mac) without ever reading the key code Nothing typed is stored or sent.
- Signing out revokes the token on the server and deletes anything still queued on disk.
- Updates install only if their signature matches the public key built into the app (Tauri updater, minisign). The private key lives only in the `TAURI_SIGNING_PRIVATE_KEY` repository secret and with the owner.
- Releases are built only by GitHub Actions and published with a SHA-256 checksum. They aren't code-signed yet (see KNOWN_LIMITATIONS).

