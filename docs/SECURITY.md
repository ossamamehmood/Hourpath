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

## Authorization

Role matrix in `src/lib/roles.ts`, enforced in services (`assertCan`). The UI only hides controls; it is never trusted.

## Input, CSRF, XSS

- All inputs validated with Zod on the server.
- Server actions: POST-only, Next.js Origin/Host check, SameSite cookies. Route handlers that change state check same-origin explicitly.
- React escapes output; no `dangerouslySetInnerHTML` except the static theme script.
- CSV export neutralises formula injection (`=`, `+`, `-`, `@`).
- Uploads checked by magic bytes, size, dimensions.

## Rate limiting

Postgres-backed fixed windows: sign-up 8/h per IP; login 10/15min per account and 30/15min per IP; password reset 4/h per account and 10/h per IP; verification resend 5/h; share-link password 10/15min; captures 40/h.

## Client links

256-bit random tokens, stored as SHA-256 with only a 4-character hint; optional scrypt password with an 8-hour, path-scoped unlock cookie; expiry; revocation; access log (hashed IP, user agent, outcome); `noindex` meta and `X-Robots-Tag`, `no-store`, `no-referrer`; queries bound to the link's workspace, client/project and dates only.

## Sensitive data

- Screenshots encrypted with AES-256-GCM (key `SCREENSHOT_ENCRYPTION_KEY`, workspace+id as authenticated data).
- IP addresses stored only as HMAC hashes (`AUTH_SECRET`).
- Rates hidden from roles without `rates.view`, including in exports.
- Secrets live only in Vercel environment variables (sensitive type). Nothing secret is prefixed `NEXT_PUBLIC_`.

## Headers

`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, HSTS, a `Permissions-Policy` allowing only same-origin display capture.

## Audit log

Sign-ins (success and failure), password changes and resets, invitations, role changes, access removal, client/project changes, edits to other people's time, timesheet decisions, client links (create, revoke, view), capture policy changes, capture deletions, exports, workspace and account deletion.

## Retention and deletion

- Daily cron removes expired captures, sessions, tokens, rate-limit rows and access logs older than a year.
- Workspace deletion cascades every tenant table.
- Account deletion removes personal data and sessions; shared-workspace time remains attributed to "Deleted user".

## Backups

Neon keeps point-in-time history for the database (window depends on the Neon plan; the free plan's window is short). For stronger protection: upgrade the Neon plan for longer restore windows, and export reports regularly. Restores are done from the Neon console by branching from a timestamp.

## Known gaps

See `KNOWN_LIMITATIONS.md` (no 2FA/SSO yet, no CSP header yet, email deliverability depends on a verified domain).
