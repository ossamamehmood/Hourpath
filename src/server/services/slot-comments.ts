import "server-only";
import type { Tx } from "../db";
import { ForbiddenError, NotFoundError, UserError } from "../errors";
import { can } from "@/lib/roles";
import { audit } from "./audit";
import { notify } from "./notifications";
import { deleteSlot, slotStartOf } from "./slots";
import type { WsCtx } from "./workspace";

/**
 * Comments on a 10-minute slot. Anyone who can see the slot can comment:
 * the person who tracked it, people who see all time, and a client viewer
 * when the slot holds time on their client's projects. A client or manager
 * can also ask for the slot to be removed; the person who tracked it (or a
 * manager) resolves that by removing the time or keeping it.
 */

export type SlotComment = {
  id: string;
  slot_start: string;
  author_id: string | null;
  author_name: string;
  author_role: string | null;
  kind: "comment" | "removal_request";
  body: string;
  created_at: Date;
  resolved_at: Date | null;
  resolved_by_name: string | null;
  resolution: "removed" | "kept" | null;
};

/** SQL: the slot (user, slot_start) holds time on the viewer's client. */
const CLIENT_SLOT_SQL = (userCol: string, slotCol: string, clientParam: string) =>
  `EXISTS (SELECT 1 FROM time_entries e JOIN projects p ON p.id = e.project_id
            WHERE e.workspace_id = $1 AND e.user_id = ${userCol} AND e.deleted_at IS NULL AND p.client_id = ${clientParam}
              AND e.started_at < ${slotCol} + interval '10 minutes' AND coalesce(e.ended_at, 'infinity'::timestamptz) > ${slotCol})`;

async function assertSlotVisible(tx: Tx, ctx: WsCtx, userId: string, slotStart: Date) {
  if (userId === ctx.userId || can(ctx.role, "time.view_all")) return;
  if (ctx.role === "client_viewer" && ctx.clientId) {
    const ok = await tx.one(`SELECT 1 WHERE ${CLIENT_SLOT_SQL("$2::uuid", "$3::timestamptz", "$4::uuid")}`, [ctx.workspace.id, userId, slotStart, ctx.clientId]);
    if (ok) return;
  }
  throw new NotFoundError("Slot");
}

/** Comments on someone's slots between from and to, oldest first. */
export async function listSlotComments(tx: Tx, ctx: WsCtx, opts: { userId: string; from: Date; to: Date }): Promise<SlotComment[]> {
  if (opts.userId !== ctx.userId && !can(ctx.role, "time.view_all") && ctx.role !== "client_viewer") throw new ForbiddenError();
  const clientOnly = ctx.role === "client_viewer";
  const rows = await tx.q<SlotComment & { slot_start: Date }>(
    `SELECT sc.id, sc.slot_start, sc.author_id, coalesce(a.name, 'Former member') AS author_name, m.role AS author_role,
            sc.kind, sc.body, sc.created_at, sc.resolved_at, r.name AS resolved_by_name, sc.resolution
       FROM slot_comments sc
       LEFT JOIN users a ON a.id = sc.author_id
       LEFT JOIN memberships m ON m.workspace_id = sc.workspace_id AND m.user_id = sc.author_id
       LEFT JOIN users r ON r.id = sc.resolved_by
      WHERE sc.workspace_id = $1 AND sc.user_id = $2 AND sc.slot_start >= $3 AND sc.slot_start < $4
        AND (NOT $5::boolean OR ${CLIENT_SLOT_SQL("sc.user_id", "sc.slot_start", "$6::uuid")})
      ORDER BY sc.slot_start, sc.created_at`,
    [ctx.workspace.id, opts.userId, slotStartOf(opts.from), opts.to, clientOnly, ctx.clientId],
  );
  return rows.map((r) => ({ ...r, slot_start: new Date(r.slot_start).toISOString() }));
}

function slotDay(ctx: WsCtx, slotStart: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ctx.workspace.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(slotStart);
}

function slotLabel(ctx: WsCtx, slotStart: Date) {
  return new Intl.DateTimeFormat("en-US", { timeZone: ctx.workspace.timezone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(slotStart);
}

export async function addSlotComment(
  tx: Tx,
  ctx: WsCtx,
  input: { userId: string; slotStart: Date; kind: "comment" | "removal_request"; body: string },
) {
  const a = slotStartOf(input.slotStart);
  if (a.getTime() !== input.slotStart.getTime()) throw new UserError("That isn't the start of a 10-minute slot.");
  const body = input.body.trim();
  if (!body) throw new UserError("Write a comment first.", "body");
  if (body.length > 2000) throw new UserError("Keep comments under 2,000 characters.", "body");
  await assertSlotVisible(tx, ctx, input.userId, a);
  if (input.kind === "removal_request") {
    if (input.userId === ctx.userId) throw new UserError("This is your own time. Delete the slot instead of asking.");
    if (ctx.role !== "client_viewer" && !can(ctx.role, "time.view_all")) throw new ForbiddenError();
    const open = await tx.one(
      `SELECT 1 FROM slot_comments WHERE workspace_id = $1 AND user_id = $2 AND slot_start = $3 AND kind = 'removal_request' AND resolved_at IS NULL`,
      [ctx.workspace.id, input.userId, a],
    );
    if (open) throw new UserError("There's already an open request to remove this slot.");
  }
  const tracked = await tx.one(
    `SELECT 1 FROM time_entries WHERE workspace_id = $1 AND user_id = $2 AND deleted_at IS NULL
        AND started_at < $3::timestamptz + interval '10 minutes' AND coalesce(ended_at, 'infinity'::timestamptz) > $3`,
    [ctx.workspace.id, input.userId, a],
  );
  if (!tracked) throw new UserError("There's no tracked time in that slot anymore.");

  const row = await tx.one<{ id: string }>(
    `INSERT INTO slot_comments (workspace_id, user_id, slot_start, author_id, kind, body) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [ctx.workspace.id, input.userId, a, ctx.userId, input.kind, body],
  );
  await audit(tx, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: input.kind === "removal_request" ? "slot.removal_requested" : "slot.commented",
    targetType: "user",
    targetId: input.userId,
    metadata: { slotStart: a.toISOString() },
  });

  // Tell the person who tracked it, and managers when a client speaks up.
  const author = await tx.one<{ name: string }>(`SELECT name FROM users WHERE id = $1`, [ctx.userId]);
  const recipients = new Set<string>();
  if (input.userId !== ctx.userId) recipients.add(input.userId);
  if (ctx.role === "client_viewer" || input.kind === "removal_request") {
    const managers = await tx.q<{ user_id: string }>(
      `SELECT user_id FROM memberships WHERE workspace_id = $1 AND status = 'active' AND role IN ('owner','admin','manager')`,
      [ctx.workspace.id],
    );
    managers.forEach((m) => recipients.add(m.user_id));
  }
  // Earlier commenters on the same slot follow the thread.
  const earlier = await tx.q<{ author_id: string }>(
    `SELECT DISTINCT author_id FROM slot_comments WHERE workspace_id = $1 AND user_id = $2 AND slot_start = $3 AND author_id IS NOT NULL`,
    [ctx.workspace.id, input.userId, a],
  );
  earlier.forEach((e) => recipients.add(e.author_id));
  recipients.delete(ctx.userId);
  const what = input.kind === "removal_request" ? "asked to remove" : "commented on";
  const short = body.length > 90 ? `${body.slice(0, 87)}...` : body;
  for (const userId of recipients) {
    await notify(tx, {
      workspaceId: ctx.workspace.id,
      userId,
      kind: input.kind === "removal_request" ? "slot_removal_requested" : "slot_comment",
      title: `${author?.name ?? "Someone"} ${what} the slot at ${slotLabel(ctx, a)}: ${short}`,
      href: `/app/${ctx.workspace.slug}/timeline?date=${slotDay(ctx, a)}&member=${input.userId}&slot=${encodeURIComponent(a.toISOString())}`,
    });
  }
  return row!.id;
}

/** Resolve a removal request: remove the slot's time, or keep it with a reason. */
export async function resolveRemovalRequest(tx: Tx, ctx: WsCtx, input: { id: string; outcome: "removed" | "kept"; reply?: string | null }) {
  const c = await tx.one<{ user_id: string; slot_start: Date; kind: string; resolved_at: Date | null; author_id: string | null }>(
    `SELECT user_id, slot_start, kind, resolved_at, author_id FROM slot_comments WHERE id = $1 AND workspace_id = $2 FOR UPDATE`,
    [input.id, ctx.workspace.id],
  );
  if (!c || c.kind !== "removal_request") throw new NotFoundError("Request");
  if (c.resolved_at) throw new UserError("This request was already resolved.");
  const own = c.user_id === ctx.userId;
  if (!own && !can(ctx.role, "time.edit_all")) throw new ForbiddenError("Only the person who tracked this time or a manager can resolve this.");
  const slotStart = new Date(c.slot_start);

  let removed = 0;
  if (input.outcome === "removed") {
    if (own && !can(ctx.role, "time.edit_all") && !ctx.workspace.allow_slot_delete) {
      throw new ForbiddenError("Your workspace doesn't let people delete their own time. Ask a manager to remove it.");
    }
    removed = await deleteSlot(tx, ctx, { userId: c.user_id, slotStart });
  }
  await tx.q(`UPDATE slot_comments SET resolved_at = now(), resolved_by = $2, resolution = $3 WHERE id = $1`, [input.id, ctx.userId, input.outcome]);
  const reply = input.reply?.trim();
  if (reply) {
    await tx.q(`INSERT INTO slot_comments (workspace_id, user_id, slot_start, author_id, kind, body) VALUES ($1,$2,$3,$4,'comment',$5)`, [
      ctx.workspace.id,
      c.user_id,
      slotStart,
      ctx.userId,
      reply.slice(0, 2000),
    ]);
  }
  await audit(tx, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: input.outcome === "removed" ? "slot.removal_accepted" : "slot.removal_declined",
    targetType: "user",
    targetId: c.user_id,
    metadata: { slotStart: slotStart.toISOString(), secondsRemoved: removed },
  });
  if (c.author_id && c.author_id !== ctx.userId) {
    await notify(tx, {
      workspaceId: ctx.workspace.id,
      userId: c.author_id,
      kind: `slot_removal_${input.outcome}`,
      title:
        input.outcome === "removed"
          ? `The slot at ${slotLabel(ctx, slotStart)} was removed, as you asked`
          : `The slot at ${slotLabel(ctx, slotStart)} was kept${reply ? `: ${reply.slice(0, 90)}` : ""}`,
      href: `/app/${ctx.workspace.slug}/timeline?date=${slotDay(ctx, slotStart)}&member=${c.user_id}`,
    });
  }
  return removed;
}

/** Authors can take back their own comment while it's unresolved. */
export async function deleteSlotComment(tx: Tx, ctx: WsCtx, id: string) {
  const c = await tx.one<{ author_id: string | null; resolved_at: Date | null }>(`SELECT author_id, resolved_at FROM slot_comments WHERE id = $1 AND workspace_id = $2`, [
    id,
    ctx.workspace.id,
  ]);
  if (!c) throw new NotFoundError("Comment");
  if (c.author_id !== ctx.userId && !can(ctx.role, "time.edit_all")) throw new ForbiddenError();
  if (c.resolved_at) throw new UserError("Resolved requests stay on record.");
  await tx.q(`DELETE FROM slot_comments WHERE id = $1`, [id]);
}

