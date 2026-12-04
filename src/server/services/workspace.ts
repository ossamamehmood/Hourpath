import "server-only";
import type { Tx } from "../db";
import { refreshWorkspaceScope } from "../db/context";
import { can, type Permission, type Role, assignableRoles, ROLE_LABEL } from "@/lib/roles";
import { ForbiddenError, NotFoundError, UserError, fromDbError } from "../errors";
import { randomToken, sha256 } from "../crypto";
import { audit } from "./audit";
import { notify } from "./notifications";

export type Workspace = {
  id: string;
  name: string;
  slug: string;
  owner_id: string;
  timezone: string;
  week_start: number;
  currency: string;
  default_rate_cents: number | null;
  screenshots_enabled: boolean;
  screenshot_interval_min: number;
  screenshot_retention_days: number;
  require_timesheet_approval: boolean;
  track_activity: boolean;
  track_apps: boolean;
  track_window_titles: boolean;
  allow_slot_delete: boolean;
  /** Client viewers see screenshots, activity and apps for their projects. */
  client_portal_details: boolean;
  /** Client viewers see amounts billed and budgets in money. */
  client_portal_amounts: boolean;
  invoice_prefix: string;
  invoice_next_number: number;
  invoice_details: string | null;
  invoice_footer: string | null;
  /** Default tax rate in basis points (1250 = 12.5%). */
  invoice_tax_bp: number;
  invoice_terms_days: number;
  /** Stop timers left running this many hours; null = never. */
  timer_autostop_hours: number | null;
};

export type WsCtx = {
  userId: string;
  workspace: Workspace;
  role: Role;
  clientId: string | null;
  ipHash?: string;
};

export function assertCan(ctx: WsCtx, permission: Permission) {
  if (!can(ctx.role, permission)) throw new ForbiddenError();
}

export async function loadCtx(tx: Tx, userId: string, slug: string): Promise<WsCtx | null> {
  const row = await tx.one<Workspace & { role: Role; client_id: string | null }>(
    `SELECT w.id, w.name, w.slug, w.owner_id, w.timezone, w.week_start, w.currency, w.default_rate_cents,
            w.screenshots_enabled, w.screenshot_interval_min, w.screenshot_retention_days, w.require_timesheet_approval,
            w.track_activity, w.track_apps, w.track_window_titles, w.allow_slot_delete,
            w.client_portal_details, w.client_portal_amounts,
            w.invoice_prefix, w.invoice_next_number, w.invoice_details, w.invoice_footer, w.invoice_tax_bp, w.invoice_terms_days,
            w.timer_autostop_hours,
            m.role, m.client_id
       FROM workspaces w JOIN memberships m ON m.workspace_id = w.id
      WHERE w.slug = $1 AND m.user_id = $2 AND m.status = 'active'`,
    [slug, userId],
  );
  if (!row) return null;
  const { role, client_id, ...workspace } = row;
  return { userId, workspace, role, clientId: client_id };
}

/** Invoice settings and the long-timer policy. */
export async function updateWorkspaceExtras(
  tx: Tx,
  ctx: WsCtx,
  input: Partial<{
    invoicePrefix: string;
    invoiceNextNumber: number;
    invoiceDetails: string | null;
    invoiceFooter: string | null;
    invoiceTaxBp: number;
    invoiceTermsDays: number;
    timerAutostopHours: number | null;
  }>,
) {
  assertCan(ctx, "workspace.manage");
  const w = ctx.workspace;
  const next = {
    invoice_prefix: input.invoicePrefix ?? w.invoice_prefix,
    invoice_next_number: input.invoiceNextNumber ?? w.invoice_next_number,
    invoice_details: input.invoiceDetails === undefined ? w.invoice_details : input.invoiceDetails,
    invoice_footer: input.invoiceFooter === undefined ? w.invoice_footer : input.invoiceFooter,
    invoice_tax_bp: input.invoiceTaxBp ?? w.invoice_tax_bp,
    invoice_terms_days: input.invoiceTermsDays ?? w.invoice_terms_days,
    timer_autostop_hours: input.timerAutostopHours === undefined ? w.timer_autostop_hours : input.timerAutostopHours,
  };
  await tx.q(
    `UPDATE workspaces SET invoice_prefix=$2, invoice_next_number=$3, invoice_details=$4, invoice_footer=$5, invoice_tax_bp=$6,
            invoice_terms_days=$7, timer_autostop_hours=$8, updated_at=now() WHERE id=$1`,
    [w.id, next.invoice_prefix, next.invoice_next_number, next.invoice_details, next.invoice_footer, next.invoice_tax_bp, next.invoice_terms_days, next.timer_autostop_hours],
  );
  await audit(tx, { workspaceId: w.id, actorId: ctx.userId, action: "workspace.updated", metadata: { section: "invoices" } });
  Object.assign(ctx.workspace, next);
}

export async function listMyWorkspaces(tx: Tx, userId: string) {
  return tx.q<{ id: string; name: string; slug: string; role: Role }>(
    `SELECT w.id, w.name, w.slug, m.role
       FROM workspaces w JOIN memberships m ON m.workspace_id = w.id
      WHERE m.user_id = $1 AND m.status = 'active'
      ORDER BY w.created_at`,
    [userId],
  );
}

export function suggestSlug(name: string) {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 40)
    .replace(/^-|-$/g, "");
  return base.length >= 3 ? base : `${base || "team"}-${Math.random().toString(36).slice(2, 6)}`;
}

export async function createWorkspace(
  tx: Tx,
  userId: string,
  input: { name: string; slug: string; timezone: string; currency: string; weekStart: number },
) {
  // Creating a workspace happens before the user is a member of it, so this
  // one insert runs with the system bypass, then scope is refreshed.
  await tx.q(`SELECT set_config('hp.bypass', 'on', true)`);
  try {
    const ws = await tx.one<{ id: string }>(
      `INSERT INTO workspaces (name, slug, owner_id, timezone, currency, week_start) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [input.name, input.slug, userId, input.timezone, input.currency, input.weekStart],
    );
    await tx.q(`INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1, $2, 'owner')`, [ws!.id, userId]);
    await audit(tx, { workspaceId: ws!.id, actorId: userId, action: "workspace.created" });
    await refreshWorkspaceScope(tx, userId);
    return ws!.id;
  } catch (err) {
    throw fromDbError(err) ?? err;
  }
}

export async function updateWorkspace(
  tx: Tx,
  ctx: WsCtx,
  input: Partial<{
    name: string;
    timezone: string;
    currency: string;
    weekStart: number;
    defaultRateCents: number | null;
    requireApproval: boolean;
    screenshotsEnabled: boolean;
    screenshotIntervalMin: number;
    screenshotRetentionDays: number;
    trackActivity: boolean;
    trackApps: boolean;
    trackWindowTitles: boolean;
    allowSlotDelete: boolean;
    clientPortalDetails: boolean;
    clientPortalAmounts: boolean;
  }>,
) {
  assertCan(ctx, "workspace.manage");
  const w = ctx.workspace;
  const next = {
    name: input.name ?? w.name,
    timezone: input.timezone ?? w.timezone,
    currency: input.currency ?? w.currency,
    week_start: input.weekStart ?? w.week_start,
    default_rate_cents: input.defaultRateCents === undefined ? w.default_rate_cents : input.defaultRateCents,
    require_timesheet_approval: input.requireApproval ?? w.require_timesheet_approval,
    screenshots_enabled: input.screenshotsEnabled ?? w.screenshots_enabled,
    screenshot_interval_min: input.screenshotIntervalMin ?? w.screenshot_interval_min,
    screenshot_retention_days: input.screenshotRetentionDays ?? w.screenshot_retention_days,
    track_activity: input.trackActivity ?? w.track_activity,
    track_apps: input.trackApps ?? w.track_apps,
    // Window titles are only kept when app tracking is on.
    track_window_titles: (input.trackApps ?? w.track_apps) && (input.trackWindowTitles ?? w.track_window_titles),
    allow_slot_delete: input.allowSlotDelete ?? w.allow_slot_delete,
    client_portal_details: input.clientPortalDetails ?? w.client_portal_details,
    client_portal_amounts: input.clientPortalAmounts ?? w.client_portal_amounts,
  };
  await tx.q(
    `UPDATE workspaces SET name=$2, timezone=$3, currency=$4, week_start=$5, default_rate_cents=$6,
            require_timesheet_approval=$7, screenshots_enabled=$8, screenshot_interval_min=$9,
            screenshot_retention_days=$10, track_activity=$11, track_apps=$12, track_window_titles=$13,
            allow_slot_delete=$14, client_portal_details=$15, client_portal_amounts=$16, updated_at=now()
      WHERE id=$1`,
    [
      w.id,
      next.name,
      next.timezone,
      next.currency,
      next.week_start,
      next.default_rate_cents,
      next.require_timesheet_approval,
      next.screenshots_enabled,
      next.screenshot_interval_min,
      next.screenshot_retention_days,
      next.track_activity,
      next.track_apps,
      next.track_window_titles,
      next.allow_slot_delete,
      next.client_portal_details,
      next.client_portal_amounts,
    ],
  );
  const trackingChange =
    next.track_activity !== w.track_activity || next.track_apps !== w.track_apps || next.track_window_titles !== w.track_window_titles;
  const screenshotChange =
    trackingChange ||
    next.allow_slot_delete !== w.allow_slot_delete ||
    next.screenshots_enabled !== w.screenshots_enabled ||
    next.screenshot_interval_min !== w.screenshot_interval_min ||
    next.screenshot_retention_days !== w.screenshot_retention_days;
  await audit(tx, {
    workspaceId: w.id,
    actorId: ctx.userId,
    action: screenshotChange ? "screenshots.settings_changed" : "workspace.updated",
    metadata: screenshotChange
      ? {
          enabled: next.screenshots_enabled,
          interval: next.screenshot_interval_min,
          retention: next.screenshot_retention_days,
          activity: next.track_activity,
          apps: next.track_apps,
          windowTitles: next.track_window_titles,
          slotDelete: next.allow_slot_delete,
        }
      : {},
  });
  if (screenshotChange && (next.screenshots_enabled !== w.screenshots_enabled || trackingChange)) {
    // Everyone who tracks time is told when capture is switched on or off.
    const members = await tx.q<{ user_id: string }>(
      `SELECT user_id FROM memberships WHERE workspace_id = $1 AND status = 'active' AND role <> 'client_viewer' AND user_id <> $2`,
      [w.id, ctx.userId],
    );
    for (const m of members) {
      await notify(tx, {
        workspaceId: w.id,
        userId: m.user_id,
        kind: "screenshots",
        title: trackingDescription(next),
        href: `/app/${w.slug}/time`,
      });
    }
  }
}

/** One sentence telling members exactly what the workspace now tracks. */
function trackingDescription(w: { screenshots_enabled: boolean; track_activity: boolean; track_apps: boolean; track_window_titles: boolean }) {
  const parts = [
    w.screenshots_enabled && "screenshots",
    w.track_activity && "activity levels (counts of keyboard and mouse use, never what you type)",
    w.track_apps && (w.track_window_titles ? "app names and window titles" : "app names"),
  ].filter(Boolean);
  return parts.length
    ? `Tracking settings changed. While your timer runs, this workspace now records ${parts.join(", ")}.`
    : "Tracking settings changed. This workspace no longer records screenshots, activity or apps.";
}

export async function deleteWorkspace(tx: Tx, ctx: WsCtx, confirmName: string) {
  assertCan(ctx, "workspace.delete");
  if (confirmName.trim() !== ctx.workspace.name) throw new UserError("Type the workspace name exactly to confirm.", "confirm");
  // Audit row goes with the workspace (cascade); log to the global stream first.
  await tx.q(`SELECT set_config('hp.bypass', 'on', true)`);
  await audit(tx, {
    workspaceId: null,
    actorId: ctx.userId,
    action: "workspace.deleted",
    targetType: "workspace",
    targetId: ctx.workspace.id,
    metadata: { name: ctx.workspace.name },
  });
  await tx.q(`DELETE FROM workspaces WHERE id = $1`, [ctx.workspace.id]);
  await tx.q(`SELECT set_config('hp.bypass', '', true)`);
}

/* ------------------------------------------------------------------------- */
/* Members and invitations                                                    */
/* ------------------------------------------------------------------------- */

export type MemberRow = {
  membership_id: string;
  user_id: string;
  name: string;
  email: string;
  role: Role;
  status: "active" | "deactivated";
  rate_cents: number | null;
  client_id: string | null;
  client_name: string | null;
  joined_at: Date;
  avatar_updated_at: Date | null;
};

export async function listMembers(tx: Tx, ctx: WsCtx) {
  const rows = await tx.q<MemberRow>(
    `SELECT m.id AS membership_id, u.id AS user_id, u.name, u.email, m.role, m.status, m.rate_cents, m.client_id,
            c.name AS client_name, m.created_at AS joined_at, u.avatar_updated_at
       FROM memberships m JOIN users u ON u.id = m.user_id
       LEFT JOIN clients c ON c.id = m.client_id
      WHERE m.workspace_id = $1
      ORDER BY m.status, CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'manager' THEN 2 WHEN 'lead' THEN 3 ELSE 4 END, u.name`,
    [ctx.workspace.id],
  );
  if (!can(ctx.role, "rates.view")) rows.forEach((r) => (r.rate_cents = null));
  if (ctx.role === "client_viewer" || ctx.role === "freelancer") {
    // Restricted roles only see names, not emails.
    rows.forEach((r) => (r.email = r.user_id === ctx.userId ? r.email : ""));
  }
  return rows;
}

export async function listInvitations(tx: Tx, ctx: WsCtx) {
  assertCan(ctx, "members.manage");
  return tx.q<{ id: string; email: string; role: Role; expires_at: Date; created_at: Date; client_name: string | null }>(
    `SELECT i.id, i.email, i.role, i.expires_at, i.created_at, c.name AS client_name
       FROM invitations i LEFT JOIN clients c ON c.id = i.client_id
      WHERE i.workspace_id = $1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL
      ORDER BY i.created_at DESC`,
    [ctx.workspace.id],
  );
}

export async function createInvitation(tx: Tx, ctx: WsCtx, input: { email: string; role: Role; clientId?: string }) {
  assertCan(ctx, "members.manage");
  if (!assignableRoles(ctx.role).includes(input.role)) throw new ForbiddenError("You can't invite someone with that role.");
  if (input.role === "client_viewer" && !input.clientId) throw new UserError("Choose which client this person can see.", "clientId");
  if (input.role !== "client_viewer") input.clientId = undefined;
  const already = await tx.one(
    `SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 AND u.email = $2 AND m.status = 'active'`,
    [ctx.workspace.id, input.email],
  );
  if (already) throw new UserError("That person is already in this workspace. Change their role from the Team page instead.", "email");
  // Replace any open invite for this address.
  await tx.q(
    `UPDATE invitations SET revoked_at = now() WHERE workspace_id = $1 AND email = $2 AND accepted_at IS NULL AND revoked_at IS NULL`,
    [ctx.workspace.id, input.email],
  );
  const token = randomToken(32);
  try {
    const inv = await tx.one<{ id: string }>(
      `INSERT INTO invitations (workspace_id, email, role, client_id, token_hash, invited_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, now() + interval '7 days') RETURNING id`,
      [ctx.workspace.id, input.email, input.role, input.clientId ?? null, sha256(token), ctx.userId],
    );
    await audit(tx, {
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      action: "member.invited",
      targetType: "invitation",
      targetId: inv!.id,
      metadata: { role: input.role },
    });
    return { id: inv!.id, token };
  } catch (err) {
    throw fromDbError(err) ?? err;
  }
}

export async function revokeInvitation(tx: Tx, ctx: WsCtx, id: string) {
  assertCan(ctx, "members.manage");
  const r = await tx.q(
    `UPDATE invitations SET revoked_at = now() WHERE id = $1 AND workspace_id = $2 AND accepted_at IS NULL RETURNING id`,
    [id, ctx.workspace.id],
  );
  if (!r.length) throw new NotFoundError("Invitation");
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "member.invite_revoked", targetId: id });
}

/** Look up an invitation by its token (system context: the invitee isn't a member yet). */
export async function findInvitation(tx: Tx, token: string) {
  if (!token || token.length > 100) return null;
  return tx.one<{
    id: string;
    workspace_id: string;
    workspace_name: string;
    workspace_slug: string;
    email: string;
    role: Role;
    client_id: string | null;
    inviter_name: string;
    expires_at: Date;
    accepted_at: Date | null;
    revoked_at: Date | null;
  }>(
    `SELECT i.id, i.workspace_id, w.name AS workspace_name, w.slug AS workspace_slug, i.email, i.role, i.client_id,
            u.name AS inviter_name, i.expires_at, i.accepted_at, i.revoked_at
       FROM invitations i JOIN workspaces w ON w.id = i.workspace_id JOIN users u ON u.id = i.invited_by
      WHERE i.token_hash = $1`,
    [sha256(token)],
  );
}

type InviteRow = NonNullable<Awaited<ReturnType<typeof findInvitation>>>;

/** Adds the member, marks the invite used and tells the admins. System context. */
async function joinFromInvitation(tx: Tx, inv: InviteRow, user: { id: string; email: string }) {
  if (inv.revoked_at) throw new UserError("This invitation is no longer valid.");
  if (inv.accepted_at) throw new UserError("This invitation was already used.");
  if (new Date(inv.expires_at).getTime() < Date.now()) throw new UserError("This invitation has expired. Ask for a new one.");
  if (inv.email !== user.email) {
    throw new UserError(`This invitation is for ${inv.email}. Sign in with that email to accept it.`);
  }
  const existing = await tx.one<{ status: string }>(`SELECT status FROM memberships WHERE workspace_id = $1 AND user_id = $2`, [inv.workspace_id, user.id]);
  if (existing) {
    // Someone who left (or was removed) comes back with the role on the new invite.
    await tx.q(
      `UPDATE memberships SET role = $3, client_id = $4, status = 'active' WHERE workspace_id = $1 AND user_id = $2 AND role <> 'owner'`,
      [inv.workspace_id, user.id, inv.role, inv.client_id],
    );
  } else {
    await tx.q(`INSERT INTO memberships (workspace_id, user_id, role, client_id) VALUES ($1, $2, $3, $4)`, [inv.workspace_id, user.id, inv.role, inv.client_id]);
  }
  await tx.q(`UPDATE invitations SET accepted_at = now() WHERE id = $1`, [inv.id]);
  await audit(tx, { workspaceId: inv.workspace_id, actorId: user.id, action: "member.joined", metadata: { role: inv.role } });
  const admins = await tx.q<{ user_id: string }>(
    `SELECT user_id FROM memberships WHERE workspace_id = $1 AND role IN ('owner','admin') AND status = 'active' AND user_id <> $2`,
    [inv.workspace_id, user.id],
  );
  for (const a of admins) {
    await notify(tx, {
      workspaceId: inv.workspace_id,
      userId: a.user_id,
      kind: "member_joined",
      title: `${user.email} joined ${inv.workspace_name} as ${ROLE_LABEL[inv.role].toLowerCase()}`,
      href: `/app/${inv.workspace_slug}/team`,
    });
  }
  return { slug: inv.workspace_slug };
}

/** Accept with the emailed link. Must run in system context. */
export async function acceptInvitation(tx: Tx, token: string, user: { id: string; email: string }) {
  const inv = await findInvitation(tx, token);
  if (!inv) throw new UserError("This invitation is no longer valid.");
  const res = await joinFromInvitation(tx, inv, user);
  // Opening the emailed link proves control of the mailbox.
  await tx.q(`UPDATE users SET email_verified_at = coalesce(email_verified_at, now()) WHERE id = $1`, [user.id]);
  return res;
}

/**
 * Open invitations addressed to this email, for people who signed up on their
 * own. Only shown once the email is confirmed, so nobody can see invites
 * meant for an address they don't own. System context.
 */
export async function myPendingInvitations(tx: Tx, email: string) {
  return tx.q<{ id: string; workspace_name: string; role: Role; client_name: string | null; inviter_name: string; expires_at: Date }>(
    `SELECT i.id, w.name AS workspace_name, i.role, c.name AS client_name, u.name AS inviter_name, i.expires_at
       FROM invitations i
       JOIN workspaces w ON w.id = i.workspace_id
       JOIN users u ON u.id = i.invited_by
       LEFT JOIN clients c ON c.id = i.client_id
      WHERE i.email = $1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
      ORDER BY i.created_at DESC`,
    [email],
  );
}

/** Accept from inside the app, by id. Needs a confirmed email. System context. */
export async function acceptInvitationById(tx: Tx, id: string, user: { id: string; email: string; emailVerified: boolean }) {
  if (!user.emailVerified) throw new UserError("Confirm your email first, then you can join.");
  const inv = await tx.one<InviteRow>(
    `SELECT i.id, i.workspace_id, w.name AS workspace_name, w.slug AS workspace_slug, i.email, i.role, i.client_id,
            u.name AS inviter_name, i.expires_at, i.accepted_at, i.revoked_at
       FROM invitations i JOIN workspaces w ON w.id = i.workspace_id JOIN users u ON u.id = i.invited_by
      WHERE i.id = $1 AND i.email = $2`,
    [id, user.email],
  );
  if (!inv) throw new UserError("This invitation is no longer valid.");
  return joinFromInvitation(tx, inv, user);
}

async function memberById(tx: Tx, ctx: WsCtx, membershipId: string) {
  const m = await tx.one<{ id: string; user_id: string; role: Role; status: string }>(
    `SELECT id, user_id, role, status FROM memberships WHERE id = $1 AND workspace_id = $2`,
    [membershipId, ctx.workspace.id],
  );
  if (!m) throw new NotFoundError("Member");
  return m;
}

export async function updateMember(
  tx: Tx,
  ctx: WsCtx,
  membershipId: string,
  input: { role?: Role; rateCents?: number | null; clientId?: string | null },
) {
  assertCan(ctx, "members.manage");
  const m = await memberById(tx, ctx, membershipId);
  if (m.role === "owner") throw new ForbiddenError("The owner's role can't be changed here.");
  if (input.role && !assignableRoles(ctx.role).includes(input.role)) throw new ForbiddenError();
  if (ctx.role === "admin" && m.role === "admin" && m.user_id !== ctx.userId && input.role) {
    throw new ForbiddenError("Only the owner can change another admin's role.");
  }
  const role = input.role ?? m.role;
  const clientId = role === "client_viewer" ? (input.clientId ?? null) : null;
  if (role === "client_viewer" && !clientId) throw new UserError("Choose which client this person can see.", "clientId");
  await tx.q(
    `UPDATE memberships SET role = $3, rate_cents = CASE WHEN $5::boolean THEN $4::integer ELSE rate_cents END, client_id = $6
      WHERE id = $1 AND workspace_id = $2`,
    [membershipId, ctx.workspace.id, role, input.rateCents ?? null, input.rateCents !== undefined, clientId],
  );
  if (input.role && input.role !== m.role) {
    await audit(tx, {
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      action: "member.role_changed",
      targetType: "user",
      targetId: m.user_id,
      metadata: { from: m.role, to: input.role },
    });
    await notify(tx, {
      workspaceId: ctx.workspace.id,
      userId: m.user_id,
      kind: "role_changed",
      title: `Your role in ${ctx.workspace.name} is now ${ROLE_LABEL[input.role].toLowerCase()}`,
      href: `/app/${ctx.workspace.slug}`,
    });
  }
}

/** Stops anyone's running timer in this workspace so time doesn't keep adding up. */
async function stopTimersFor(tx: Tx, workspaceId: string, userId: string) {
  await tx.q(
    `UPDATE time_entries
        SET ended_at = least(now(), started_at + interval '24 hours'),
            paused_seconds = paused_seconds + CASE WHEN pause_started_at IS NOT NULL THEN floor(greatest(0, extract(epoch FROM (least(now(), started_at + interval '24 hours') - pause_started_at))))::int ELSE 0 END,
            pause_started_at = NULL, updated_at = now()
      WHERE workspace_id = $1 AND user_id = $2 AND ended_at IS NULL AND deleted_at IS NULL`,
    [workspaceId, userId],
  );
}

/** Anyone but the owner can leave. Their tracked time stays with the workspace. */
export async function leaveWorkspace(tx: Tx, ctx: WsCtx) {
  if (ctx.role === "owner") throw new UserError("Owners can't leave. Make someone else the owner first, from the Team page.");
  await stopTimersFor(tx, ctx.workspace.id, ctx.userId);
  await tx.q(`UPDATE memberships SET status = 'deactivated' WHERE workspace_id = $1 AND user_id = $2`, [ctx.workspace.id, ctx.userId]);
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "member.left", targetType: "user", targetId: ctx.userId });
  const me = await tx.one<{ name: string }>(`SELECT name FROM users WHERE id = $1`, [ctx.userId]);
  const admins = await tx.q<{ user_id: string }>(
    `SELECT user_id FROM memberships WHERE workspace_id = $1 AND role IN ('owner','admin') AND status = 'active'`,
    [ctx.workspace.id],
  );
  for (const a of admins) {
    await notify(tx, { workspaceId: ctx.workspace.id, userId: a.user_id, kind: "member_left", title: `${me?.name ?? "Someone"} left ${ctx.workspace.name}`, href: `/app/${ctx.workspace.slug}/team` });
  }
}

/** The owner hands the workspace to another active member and becomes an admin. */
export async function transferOwnership(tx: Tx, ctx: WsCtx, membershipId: string) {
  if (ctx.role !== "owner") throw new ForbiddenError("Only the owner can hand over the workspace.");
  const m = await memberById(tx, ctx, membershipId);
  if (m.user_id === ctx.userId) throw new UserError("You're already the owner.");
  if (m.status !== "active") throw new UserError("Restore their access first.");
  if (m.role === "client_viewer") throw new UserError("Client viewers can't own a workspace. Change their role first.");
  await tx.q(`UPDATE memberships SET role = 'owner', client_id = NULL WHERE id = $1 AND workspace_id = $2`, [membershipId, ctx.workspace.id]);
  await tx.q(`UPDATE memberships SET role = 'admin' WHERE workspace_id = $1 AND user_id = $2`, [ctx.workspace.id, ctx.userId]);
  await tx.q(`UPDATE workspaces SET owner_id = $2, updated_at = now() WHERE id = $1`, [ctx.workspace.id, m.user_id]);
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "workspace.ownership_transferred", targetType: "user", targetId: m.user_id });
  await notify(tx, {
    workspaceId: ctx.workspace.id,
    userId: m.user_id,
    kind: "ownership_transferred",
    title: `You're now the owner of ${ctx.workspace.name}`,
    href: `/app/${ctx.workspace.slug}/settings`,
  });
}

export async function setMemberStatus(tx: Tx, ctx: WsCtx, membershipId: string, status: "active" | "deactivated") {
  assertCan(ctx, "members.manage");
  const m = await memberById(tx, ctx, membershipId);
  if (m.role === "owner") throw new ForbiddenError("The owner can't be deactivated.");
  if (m.user_id === ctx.userId) throw new UserError("You can't deactivate yourself.");
  await tx.q(`UPDATE memberships SET status = $3 WHERE id = $1 AND workspace_id = $2`, [membershipId, ctx.workspace.id, status]);
  if (status === "deactivated") await stopTimersFor(tx, ctx.workspace.id, m.user_id);
  await audit(tx, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: status === "active" ? "member.reactivated" : "member.deactivated",
    targetType: "user",
    targetId: m.user_id,
  });
}

/* ------------------------------------------------------------------------- */
/* Clients                                                                    */
/* ------------------------------------------------------------------------- */

export type ClientRow = {
  id: string;
  name: string;
  contact_name: string | null;
  contact_email: string | null;
  notes: string | null;
  archived_at: Date | null;
  project_count: number;
  tracked_seconds: number;
  billable_seconds: number;
};

export async function listClients(tx: Tx, ctx: WsCtx, opts: { includeArchived?: boolean } = {}) {
  const restrict = ctx.role === "client_viewer" ? ctx.clientId : null;
  return tx.q<ClientRow>(
    `SELECT c.id, c.name, c.contact_name, c.contact_email, c.notes, c.archived_at,
            (SELECT count(*)::int FROM projects p WHERE p.client_id = c.id AND p.archived_at IS NULL) AS project_count,
            coalesce((SELECT sum(${DURATION_SQL("e")})::float8 FROM time_entries e JOIN projects p ON p.id = e.project_id
                       WHERE p.client_id = c.id AND e.deleted_at IS NULL), 0) AS tracked_seconds,
            coalesce((SELECT sum(${DURATION_SQL("e")})::float8 FROM time_entries e JOIN projects p ON p.id = e.project_id
                       WHERE p.client_id = c.id AND e.deleted_at IS NULL AND e.billable), 0) AS billable_seconds
       FROM clients c
      WHERE c.workspace_id = $1 AND ($2::boolean OR c.archived_at IS NULL) AND ($3::uuid IS NULL OR c.id = $3)
      ORDER BY c.archived_at NULLS FIRST, lower(c.name)`,
    [ctx.workspace.id, Boolean(opts.includeArchived), restrict],
  );
}

export async function getClient(tx: Tx, ctx: WsCtx, id: string) {
  if (ctx.role === "client_viewer" && ctx.clientId !== id) throw new NotFoundError("Client");
  const c = await tx.one<ClientRow>(
    `SELECT id, name, contact_name, contact_email, notes, archived_at, 0 AS project_count, 0 AS tracked_seconds, 0 AS billable_seconds
       FROM clients WHERE id = $1 AND workspace_id = $2`,
    [id, ctx.workspace.id],
  );
  if (!c) throw new NotFoundError("Client");
  return c;
}

export async function saveClient(
  tx: Tx,
  ctx: WsCtx,
  input: { id?: string; name: string; contactName?: string | null; contactEmail?: string | null; notes?: string | null },
) {
  assertCan(ctx, "clients.manage");
  if (input.id) {
    const r = await tx.q(
      `UPDATE clients SET name=$3, contact_name=$4, contact_email=$5, notes=$6, updated_at=now() WHERE id=$1 AND workspace_id=$2 RETURNING id`,
      [input.id, ctx.workspace.id, input.name, input.contactName ?? null, input.contactEmail ?? null, input.notes ?? null],
    );
    if (!r.length) throw new NotFoundError("Client");
    await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "client.updated", targetType: "client", targetId: input.id });
    return input.id;
  }
  const c = await tx.one<{ id: string }>(
    `INSERT INTO clients (workspace_id, name, contact_name, contact_email, notes) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [ctx.workspace.id, input.name, input.contactName ?? null, input.contactEmail ?? null, input.notes ?? null],
  );
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "client.created", targetType: "client", targetId: c!.id });
  return c!.id;
}

export async function setClientArchived(tx: Tx, ctx: WsCtx, id: string, archived: boolean) {
  assertCan(ctx, "clients.manage");
  const r = await tx.q(
    `UPDATE clients SET archived_at = CASE WHEN $3::boolean THEN now() ELSE NULL END, updated_at = now() WHERE id=$1 AND workspace_id=$2 RETURNING id`,
    [id, ctx.workspace.id, archived],
  );
  if (!r.length) throw new NotFoundError("Client");
  await audit(tx, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: archived ? "client.archived" : "client.restored",
    targetType: "client",
    targetId: id,
  });
}

/* ------------------------------------------------------------------------- */
/* Projects                                                                   */
/* ------------------------------------------------------------------------- */

/** Worked seconds for an entry alias, live for running timers. */
export const DURATION_SQL = (a: string) =>
  `greatest(0, extract(epoch FROM (coalesce(${a}.ended_at, now()) - ${a}.started_at)) - ${a}.paused_seconds
     - CASE WHEN ${a}.pause_started_at IS NOT NULL THEN extract(epoch FROM (now() - ${a}.pause_started_at)) ELSE 0 END)`;

/**
 * Money for one entry: billable time x its rate, but only on hourly projects.
 * Fixed-price projects are counted once, as their price (see fixedPriceSql).
 */
export const ENTRY_AMOUNT_SQL = (e = "e", p = "p") =>
  `(CASE WHEN ${e}.billable AND coalesce(${p}.billing_type, 'hourly') = 'hourly' THEN ${DURATION_SQL(e)} / 3600.0 * coalesce(${e}.rate_cents, 0) ELSE 0 END)`;

export type ProjectRow = {
  id: string;
  name: string;
  description: string | null;
  color: string;
  billable: boolean;
  rate_cents: number | null;
  billing_type: "hourly" | "fixed";
  fixed_price_cents: number | null;
  budget_minutes: number | null;
  budget_cents: number | null;
  deadline: string | null;
  visibility: "workspace" | "members";
  archived_at: Date | null;
  client_id: string | null;
  client_name: string | null;
  tracked_seconds: number;
  billable_seconds: number;
  billable_amount_cents: number;
  member_count: number;
};

/** Projects this person may track time on or see. */
function projectAccessSql(ctx: WsCtx, alias = "p") {
  if (ctx.role === "client_viewer") return `${alias}.client_id = '${ctx.clientId}'::uuid`;
  if (can(ctx.role, "time.view_all")) return "true";
  return `(${alias}.visibility = 'workspace' AND '${ctx.role}' <> 'freelancer'
           OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = ${alias}.id AND pm.user_id = '${ctx.userId}'::uuid))`;
}

export async function listProjects(tx: Tx, ctx: WsCtx, opts: { includeArchived?: boolean; clientId?: string } = {}) {
  const rows = await tx.q<ProjectRow>(
    `SELECT p.id, p.name, p.description, p.color, p.billable, p.rate_cents, p.billing_type, p.fixed_price_cents, p.budget_minutes, p.budget_cents,
            to_char(p.deadline, 'YYYY-MM-DD') AS deadline, p.visibility, p.archived_at, p.client_id, c.name AS client_name,
            coalesce(t.tracked, 0)::float8 AS tracked_seconds, coalesce(t.billable, 0)::float8 AS billable_seconds,
            (CASE WHEN p.billing_type = 'fixed' THEN coalesce(p.fixed_price_cents, 0) ELSE coalesce(t.amount, 0) END)::float8 AS billable_amount_cents,
            (SELECT count(*)::int FROM project_members pm WHERE pm.project_id = p.id) AS member_count
       FROM projects p
       LEFT JOIN clients c ON c.id = p.client_id
       LEFT JOIN LATERAL (
         SELECT sum(${DURATION_SQL("e")}) AS tracked,
                sum(${DURATION_SQL("e")}) FILTER (WHERE e.billable) AS billable,
                sum(${ENTRY_AMOUNT_SQL("e", "p")}) AS amount
           FROM time_entries e WHERE e.project_id = p.id AND e.deleted_at IS NULL
       ) t ON true
      WHERE p.workspace_id = $1 AND ($2::boolean OR p.archived_at IS NULL)
        AND ($3::uuid IS NULL OR p.client_id = $3) AND ${projectAccessSql(ctx)}
      ORDER BY p.archived_at NULLS FIRST, lower(p.name)`,
    [ctx.workspace.id, Boolean(opts.includeArchived), opts.clientId ?? null],
  );
  if (!can(ctx.role, "rates.view")) {
    rows.forEach((r) => {
      r.rate_cents = null;
      r.fixed_price_cents = null;
      r.budget_cents = null;
      r.billable_amount_cents = 0;
    });
  }
  return rows;
}

export async function getProject(tx: Tx, ctx: WsCtx, id: string) {
  const [p] = (await listProjects(tx, ctx, { includeArchived: true })).filter((x) => x.id === id);
  if (!p) throw new NotFoundError("Project");
  const members = await tx.q<{ user_id: string; name: string }>(
    `SELECT u.id AS user_id, u.name FROM project_members pm JOIN users u ON u.id = pm.user_id WHERE pm.project_id = $1 ORDER BY u.name`,
    [id],
  );
  return { ...p, members };
}

export async function assertProjectTrackable(tx: Tx, ctx: WsCtx, projectId: string | null | undefined, taskId?: string | null) {
  if (!projectId) {
    if (taskId) throw new UserError("Choose a project for this task.", "taskId");
    return null;
  }
  const p = await tx.one<{ id: string; billable: boolean; rate_cents: number | null; archived_at: Date | null }>(
    `SELECT p.id, p.billable, p.rate_cents, p.archived_at FROM projects p WHERE p.id = $1 AND p.workspace_id = $2 AND ${projectAccessSql(ctx)}`,
    [projectId, ctx.workspace.id],
  );
  if (!p) throw new NotFoundError("Project");
  if (p.archived_at) throw new UserError("That project is archived.", "projectId");
  if (taskId) {
    const t = await tx.one(`SELECT 1 FROM tasks WHERE id = $1 AND project_id = $2 AND workspace_id = $3`, [taskId, projectId, ctx.workspace.id]);
    if (!t) throw new NotFoundError("Task");
  }
  return p;
}

export async function saveProject(
  tx: Tx,
  ctx: WsCtx,
  input: {
    id?: string;
    name: string;
    description?: string | null;
    clientId?: string | null;
    color: string;
    billable: boolean;
    rateCents: number | null;
    billingType?: "hourly" | "fixed";
    fixedPriceCents?: number | null;
    /** Hourly projects: also re-rate time already tracked on this project. */
    applyRateToPast?: boolean;
    budgetMinutes: number | null;
    budgetCents: number | null;
    deadline: string | null;
    visibility: "workspace" | "members";
    memberIds?: string[];
  },
) {
  assertCan(ctx, "projects.manage");
  const billingType = input.billingType ?? "hourly";
  if (billingType === "fixed" && input.fixedPriceCents == null) throw new UserError("Enter the fixed price for this project.", "fixedPrice");
  if (input.clientId) {
    const c = await tx.one(`SELECT 1 FROM clients WHERE id = $1 AND workspace_id = $2`, [input.clientId, ctx.workspace.id]);
    if (!c) throw new NotFoundError("Client");
  }
  const params = [
    ctx.workspace.id,
    input.name,
    input.description ?? null,
    input.clientId ?? null,
    input.color,
    input.billable,
    input.rateCents,
    input.budgetMinutes,
    input.budgetCents,
    input.deadline,
    input.visibility,
    billingType,
    billingType === "fixed" ? input.fixedPriceCents : null,
  ];
  let id = input.id;
  if (id) {
    const r = await tx.q(
      `UPDATE projects SET name=$2, description=$3, client_id=$4, color=$5, billable=$6, rate_cents=$7, budget_minutes=$8,
              budget_cents=$9, deadline=$10, visibility=$11, billing_type=$12, fixed_price_cents=$13, updated_at=now()
        WHERE id=$14 AND workspace_id=$1 RETURNING id`,
      [...params, id],
    );
    if (!r.length) throw new NotFoundError("Project");
    await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "project.updated", targetType: "project", targetId: id });
  } else {
    const p = await tx.one<{ id: string }>(
      `INSERT INTO projects (workspace_id, name, description, client_id, color, billable, rate_cents, budget_minutes, budget_cents, deadline, visibility,
                             billing_type, fixed_price_cents)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      params,
    );
    id = p!.id;
    await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "project.created", targetType: "project", targetId: id });
  }
  // Re-rate past time on an hourly project: the project's rate, or else each
  // person's rate, or else the workspace default (the same order as new time).
  if (input.id && billingType === "hourly" && input.applyRateToPast) {
    const n = await tx.q(
      `UPDATE time_entries e SET rate_cents = coalesce($3::integer,
              (SELECT m.rate_cents FROM memberships m WHERE m.workspace_id = e.workspace_id AND m.user_id = e.user_id),
              (SELECT w.default_rate_cents FROM workspaces w WHERE w.id = e.workspace_id)), updated_at = now()
        WHERE e.project_id = $1 AND e.workspace_id = $2 AND e.deleted_at IS NULL RETURNING e.id`,
      [id, ctx.workspace.id, input.rateCents],
    );
    if (n.length) await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "project.rate_applied", targetType: "project", targetId: id, metadata: { entries: n.length, rate_cents: input.rateCents } });
  }
  if (input.memberIds) {
    const valid = await tx.q<{ user_id: string }>(
      `SELECT user_id FROM memberships WHERE workspace_id = $1 AND user_id = ANY($2::uuid[]) AND role <> 'client_viewer'`,
      [ctx.workspace.id, input.memberIds],
    );
    await tx.q(`DELETE FROM project_members WHERE project_id = $1`, [id]);
    for (const v of valid) {
      await tx.q(`INSERT INTO project_members (workspace_id, project_id, user_id) VALUES ($1,$2,$3)`, [ctx.workspace.id, id, v.user_id]);
    }
  }
  return id;
}

export async function setProjectArchived(tx: Tx, ctx: WsCtx, id: string, archived: boolean) {
  assertCan(ctx, "projects.manage");
  const r = await tx.q(
    `UPDATE projects SET archived_at = CASE WHEN $3::boolean THEN now() ELSE NULL END, updated_at=now() WHERE id=$1 AND workspace_id=$2 RETURNING id`,
    [id, ctx.workspace.id, archived],
  );
  if (!r.length) throw new NotFoundError("Project");
  await audit(tx, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: archived ? "project.archived" : "project.restored",
    targetType: "project",
    targetId: id,
  });
}

/* ------------------------------------------------------------------------- */
/* Tasks                                                                      */
/* ------------------------------------------------------------------------- */

export type TaskRow = {
  id: string;
  project_id: string;
  name: string;
  status: "open" | "done";
  assignee_id: string | null;
  assignee_name: string | null;
  estimate_minutes: number | null;
  tracked_seconds: number;
};

export async function listTasks(tx: Tx, ctx: WsCtx, projectId?: string) {
  return tx.q<TaskRow>(
    `SELECT t.id, t.project_id, t.name, t.status, t.assignee_id, u.name AS assignee_name, t.estimate_minutes,
            coalesce((SELECT sum(${DURATION_SQL("e")}) FROM time_entries e WHERE e.task_id = t.id AND e.deleted_at IS NULL), 0)::float8 AS tracked_seconds
       FROM tasks t JOIN projects p ON p.id = t.project_id LEFT JOIN users u ON u.id = t.assignee_id
      WHERE t.workspace_id = $1 AND ($2::uuid IS NULL OR t.project_id = $2) AND p.archived_at IS NULL AND ${projectAccessSql(ctx)}
      ORDER BY t.status, t.created_at`,
    [ctx.workspace.id, projectId ?? null],
  );
}

export async function saveTask(
  tx: Tx,
  ctx: WsCtx,
  input: { id?: string; projectId: string; name: string; assigneeId?: string | null; estimateMinutes?: number | null; status?: "open" | "done" },
) {
  assertCan(ctx, "tasks.manage");
  const p = await tx.one(`SELECT 1 FROM projects WHERE id = $1 AND workspace_id = $2`, [input.projectId, ctx.workspace.id]);
  if (!p) throw new NotFoundError("Project");
  if (input.assigneeId) {
    const m = await tx.one(`SELECT 1 FROM memberships WHERE workspace_id=$1 AND user_id=$2 AND role <> 'client_viewer'`, [
      ctx.workspace.id,
      input.assigneeId,
    ]);
    if (!m) throw new UserError("That person isn't in this workspace.", "assigneeId");
  }
  if (input.id) {
    const r = await tx.q(
      `UPDATE tasks SET name=$3, assignee_id=$4, estimate_minutes=$5, status=coalesce($6, status), updated_at=now()
        WHERE id=$1 AND workspace_id=$2 RETURNING id`,
      [input.id, ctx.workspace.id, input.name, input.assigneeId ?? null, input.estimateMinutes ?? null, input.status ?? null],
    );
    if (!r.length) throw new NotFoundError("Task");
    return input.id;
  }
  const t = await tx.one<{ id: string }>(
    `INSERT INTO tasks (workspace_id, project_id, name, assignee_id, estimate_minutes) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [ctx.workspace.id, input.projectId, input.name, input.assigneeId ?? null, input.estimateMinutes ?? null],
  );
  if (input.assigneeId && input.assigneeId !== ctx.userId) {
    await notify(tx, {
      workspaceId: ctx.workspace.id,
      userId: input.assigneeId,
      kind: "task_assigned",
      title: `New task: ${input.name}`,
      href: `/app/${ctx.workspace.slug}/projects/${input.projectId}`,
    });
  }
  return t!.id;
}

export async function setTaskStatus(tx: Tx, ctx: WsCtx, id: string, status: "open" | "done") {
  // Assignees may tick off their own tasks.
  const t = await tx.one<{ assignee_id: string | null }>(`SELECT assignee_id FROM tasks WHERE id=$1 AND workspace_id=$2`, [id, ctx.workspace.id]);
  if (!t) throw new NotFoundError("Task");
  if (!can(ctx.role, "tasks.manage") && t.assignee_id !== ctx.userId) throw new ForbiddenError();
  await tx.q(`UPDATE tasks SET status=$3, updated_at=now() WHERE id=$1 AND workspace_id=$2`, [id, ctx.workspace.id, status]);
}

export async function deleteTask(tx: Tx, ctx: WsCtx, id: string) {
  assertCan(ctx, "tasks.manage");
  const r = await tx.q(`DELETE FROM tasks WHERE id=$1 AND workspace_id=$2 RETURNING id`, [id, ctx.workspace.id]);
  if (!r.length) throw new NotFoundError("Task");
}

/** What a new workspace has done so far, for the dashboard's "Get set up" checklist. */
export async function setupProgress(tx: Tx, ctx: WsCtx) {
  const r = await tx.one<{ clients: boolean; projects: boolean; tracked: boolean; team: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM clients WHERE workspace_id = $1) AS clients,
            EXISTS (SELECT 1 FROM projects WHERE workspace_id = $1) AS projects,
            EXISTS (SELECT 1 FROM time_entries WHERE workspace_id = $1 AND deleted_at IS NULL) AS tracked,
            (SELECT count(*) FROM memberships WHERE workspace_id = $1) > 1
              OR EXISTS (SELECT 1 FROM invitations WHERE workspace_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()) AS team`,
    [ctx.workspace.id],
  );
  return r!;
}
