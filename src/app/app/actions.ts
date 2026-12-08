"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { runAction, inWorkspace, str, bool, type ActionState } from "@/server/actions";
import { getSessionUser, destroyAllSessions, destroySession, requireUser } from "@/server/auth/session";
import { withSystem, withUser } from "@/server/db/context";
import { UserError } from "@/server/errors";
import { requestMeta, appUrl } from "@/server/request";
import { sendEmail } from "@/server/email";
import { rateLimit } from "@/server/rate-limit";
import { verifyPassword } from "@/server/crypto";
import * as ws from "@/server/services/workspace";
import * as time from "@/server/services/time";
import * as share from "@/server/services/share";
import * as shots from "@/server/services/screenshots";
import * as slots from "@/server/services/slots";
import * as portal from "@/server/services/client-portal";
import * as invoices from "@/server/services/invoices";
import * as slotComments from "@/server/services/slot-comments";
import { markAllRead } from "@/server/services/notifications";
import { changePassword } from "@/server/services/auth";
import { audit } from "@/server/services/audit";
import * as devices from "@/server/services/devices";
import {
  email as emailSchema,
  hoursToMinutes,
  isoDate,
  moneyCents,
  optionalUuid,
  password as passwordSchema,
  personName,
  role as roleSchema,
  slug as slugSchema,
  timezone as tzSchema,
  uuid,
} from "@/lib/validation";
import { PROJECT_COLORS } from "@/lib/format";
import { isEmailConfigured } from "@/server/email";
import { invitationEmail } from "@/server/email-templates";
import type { Role } from "@/lib/roles";

const done = (message?: string, data?: Record<string, unknown>): ActionState => ({ ok: true, message, data, at: Date.now() });
const refresh = (slug: string, sub = "") => revalidatePath(`/app/${slug}${sub}`, "layout");

/* ------------------------------------------------------------------------- */
/* Workspace lifecycle                                                        */
/* ------------------------------------------------------------------------- */

export async function createWorkspaceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireUser();
    const input = z
      .object({
        name: z.string().trim().min(1, "Name your workspace.").max(80),
        slug: slugSchema,
        timezone: tzSchema,
        currency: z.string().regex(/^[A-Z]{3}$/),
        weekStart: z.coerce.number().int().min(0).max(6),
      })
      .parse({
        name: str(fd, "name"),
        slug: str(fd, "slug"),
        timezone: str(fd, "timezone"),
        currency: str(fd, "currency") ?? "USD",
        weekStart: str(fd, "weekStart") ?? "1",
      });
    await withUser(user.id, (tx) => ws.createWorkspace(tx, user.id, input));
    redirect(`/app/${input.slug}?welcome=1`);
  });
}

export async function updateWorkspaceAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const section = str(fd, "section");
    if (section === "invoices") {
      const input = z
        .object({
          prefix: z.string().trim().max(12).regex(/^[A-Za-z0-9#/_-]*$/, "Use letters, numbers, - / _ or #."),
          next: z.coerce.number().int().min(1).max(99999999),
          details: z.string().max(1000),
          footer: z.string().max(1000),
          tax: z.coerce.number().min(0).max(100),
          terms: z.coerce.number().int().min(0).max(365),
        })
        .parse({
          prefix: str(fd, "prefix") ?? "",
          next: str(fd, "next"),
          details: str(fd, "details") ?? "",
          footer: str(fd, "footer") ?? "",
          tax: str(fd, "tax") ?? "0",
          terms: str(fd, "terms") ?? "14",
        });
      await inWorkspace(slug, (tx, ctx) =>
        ws.updateWorkspaceExtras(tx, ctx, {
          invoicePrefix: input.prefix,
          invoiceNextNumber: input.next,
          invoiceDetails: input.details.trim() || null,
          invoiceFooter: input.footer.trim() || null,
          invoiceTaxBp: Math.round(input.tax * 100),
          invoiceTermsDays: input.terms,
        }),
      );
      refresh(slug);
      return done("Invoice settings saved");
    }
    if (section === "timers") {
      const raw = str(fd, "autostop") ?? "";
      const hours = raw === "" ? null : z.coerce.number().int().min(4).max(24).parse(raw);
      await inWorkspace(slug, (tx, ctx) => ws.updateWorkspaceExtras(tx, ctx, { timerAutostopHours: hours }));
      refresh(slug);
      return done(hours ? `Timers stop after ${hours} hours` : "Timers never stop on their own");
    }
    if (section === "portal") {
      await inWorkspace(slug, (tx, ctx) =>
        ws.updateWorkspace(tx, ctx, { clientPortalDetails: bool(fd, "portalDetails"), clientPortalAmounts: bool(fd, "portalAmounts") }),
      );
      refresh(slug);
      return done("Client portal settings saved");
    }
    if (section === "capture") {
      const input = z
        .object({ interval: z.coerce.number().int().min(2).max(60), retention: z.coerce.number().int().min(1).max(365) })
        .parse({ interval: str(fd, "interval"), retention: str(fd, "retention") });
      await inWorkspace(slug, (tx, ctx) =>
        ws.updateWorkspace(tx, ctx, {
          screenshotsEnabled: bool(fd, "enabled"),
          screenshotIntervalMin: input.interval,
          screenshotRetentionDays: input.retention,
          trackActivity: bool(fd, "activity"),
          trackApps: bool(fd, "apps"),
          trackWindowTitles: bool(fd, "windowTitles"),
          allowSlotDelete: bool(fd, "slotDelete"),
        }),
      );
    } else {
      const input = z
        .object({
          name: z.string().trim().min(1).max(80),
          timezone: tzSchema,
          currency: z.string().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code."),
          weekStart: z.coerce.number().int().min(0).max(6),
          defaultRate: moneyCents,
        })
        .parse({
          name: str(fd, "name"),
          timezone: str(fd, "timezone"),
          currency: (str(fd, "currency") ?? "").toUpperCase(),
          weekStart: str(fd, "weekStart"),
          defaultRate: str(fd, "defaultRate"),
        });
      await inWorkspace(slug, (tx, ctx) =>
        ws.updateWorkspace(tx, ctx, {
          name: input.name,
          timezone: input.timezone,
          currency: input.currency,
          weekStart: input.weekStart,
          defaultRateCents: input.defaultRate,
          requireApproval: bool(fd, "requireApproval"),
        }),
      );
    }
    refresh(slug);
    return done("Settings saved");
  });
}

export async function deleteWorkspaceAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => ws.deleteWorkspace(tx, ctx, str(fd, "confirm") ?? ""));
    redirect("/app");
  });
}

/* ------------------------------------------------------------------------- */
/* Members                                                                    */
/* ------------------------------------------------------------------------- */

/**
 * Invitations send email from HourPath's own address, so they're limited:
 * a confirmed email first, then at most 30 an hour and 100 a day per person.
 * This keeps throwaway accounts from using HourPath to spam strangers.
 */
async function assertCanSendInvites(user: Awaited<ReturnType<typeof getSessionUser>>) {
  if (!user) throw new UserError("Sign in first.");
  if (isEmailConfigured() && !user.emailVerified) throw new UserError("Confirm your email before inviting people. Check your inbox for the link.");
  const hour = await rateLimit(`invite-h:${user.id}`, 30, 3600);
  const day = await rateLimit(`invite-d:${user.id}`, 100, 86400);
  if (!hour || !day) throw new UserError("You've sent a lot of invitations. Try again a little later.");
}

export async function inviteAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = z
      .object({ email: emailSchema, role: roleSchema, clientId: optionalUuid })
      .parse({ email: str(fd, "email"), role: str(fd, "role"), clientId: str(fd, "clientId") });
    const user = await getSessionUser();
    await assertCanSendInvites(user);
    const res = await inWorkspace(slug, async (tx, ctx) => ({ ...(await ws.createInvitation(tx, ctx, input)),
      workspaceName: ctx.workspace.name,
      clientName: input.clientId ? ((await tx.one<{ name: string }>(`SELECT name FROM clients WHERE id = $1`, [input.clientId]))?.name ?? null) : null,
    }));
    const link = `${appUrl()}/invite/${res.token}`;
    const mail = await sendEmail(
      invitationEmail({ to: input.email, inviter: user?.name ?? "A teammate", workspace: res.workspaceName, role: input.role, clientName: res.clientName, link }),
    );
    refresh(slug, "/team");
    return done(mail.ok ? `Invitation sent to ${input.email}` : "Invitation created. Email isn't configured, so share the link yourself.", {
      link,
      emailed: mail.ok && !("devLink" in mail && mail.devLink),
    });
  });
}

/** Sends a fresh link (the old one stops working) to the same address and role. */
export async function resendInviteAction(slug: string, id: string): Promise<ActionState> {
  return runAction(async () => {
    const user = await getSessionUser();
    await assertCanSendInvites(user);
    const res = await inWorkspace(slug, async (tx, ctx) => {
      const old = await tx.one<{ email: string; role: Role; client_id: string | null; client_name: string | null }>(
        `SELECT i.email, i.role, i.client_id, c.name AS client_name FROM invitations i LEFT JOIN clients c ON c.id = i.client_id
          WHERE i.id = $1 AND i.workspace_id = $2 AND i.accepted_at IS NULL AND i.revoked_at IS NULL`,
        [uuid.parse(id), ctx.workspace.id],
      );
      if (!old) throw new UserError("That invitation was already used or withdrawn.");
      const inv = await ws.createInvitation(tx, ctx, { email: old.email, role: old.role, clientId: old.client_id ?? undefined });
      return { ...inv, email: old.email, role: old.role, clientName: old.client_name, workspaceName: ctx.workspace.name };
    });
    const link = `${appUrl()}/invite/${res.token}`;
    const mail = await sendEmail(invitationEmail({ to: res.email, inviter: user?.name ?? "A teammate", workspace: res.workspaceName, role: res.role, clientName: res.clientName, link }));
    refresh(slug, "/team");
    return done(mail.ok ? `New invitation sent to ${res.email}` : "New link ready. Email isn't set up, so share it yourself.", { link });
  });
}

export async function leaveWorkspaceAction(slug: string): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => ws.leaveWorkspace(tx, ctx));
    revalidatePath("/app", "layout");
    return done("You left the workspace");
  });
}

export async function transferOwnershipAction(slug: string, membershipId: string): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => ws.transferOwnership(tx, ctx, uuid.parse(membershipId)));
    revalidatePath(`/app/${slug}`, "layout");
    return done("Ownership handed over. You're an admin now.");
  });
}

/** Join from the invitations list in the app (onboarding or Account). */
export async function joinInvitationAction(id: string): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireUser();
    const res = await withSystem((tx) =>
      ws.acceptInvitationById(tx, uuid.parse(id), { id: user.id, email: user.email, emailVerified: user.emailVerified || !isEmailConfigured() }),
    );
    revalidatePath("/app", "layout");
    return done("You're in", { slug: res.slug });
  });
}

export async function revokeInviteAction(slug: string, id: string): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => ws.revokeInvitation(tx, ctx, uuid.parse(id)));
    refresh(slug, "/team");
    return done("Invitation withdrawn");
  });
}

export async function updateMemberAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = z
      .object({ id: uuid, role: roleSchema.optional(), rate: moneyCents, clientId: optionalUuid })
      .parse({ id: str(fd, "id"), role: str(fd, "role") || undefined, rate: str(fd, "rate"), clientId: str(fd, "clientId") });
    await inWorkspace(slug, (tx, ctx) =>
      ws.updateMember(tx, ctx, input.id, { role: input.role, rateCents: fd.has("rate") ? input.rate : undefined, clientId: input.clientId ?? null }),
    );
    refresh(slug, "/team");
    return done("Member updated");
  });
}

export async function setMemberStatusAction(slug: string, id: string, status: "active" | "deactivated"): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => ws.setMemberStatus(tx, ctx, uuid.parse(id), status));
    refresh(slug, "/team");
    return done(status === "active" ? "Access restored" : "Access removed. Their time stays in reports.");
  });
}

/* ------------------------------------------------------------------------- */
/* Clients, projects, tasks                                                   */
/* ------------------------------------------------------------------------- */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export async function saveClientAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = z
      .object({
        id: optionalUuid,
        name: z.string().trim().min(1, "Give the client a name.").max(120),
        contactName: optionalText(120),
        contactEmail: z
          .string()
          .trim()
          .optional()
          .transform((v) => (v ? v : null))
          .pipe(emailSchema.nullable()),
        notes: optionalText(2000),
      })
      .parse({ id: str(fd, "id"), name: str(fd, "name"), contactName: str(fd, "contactName"), contactEmail: str(fd, "contactEmail"), notes: str(fd, "notes") });
    const id = await inWorkspace(slug, (tx, ctx) => ws.saveClient(tx, ctx, input));
    refresh(slug);
    return done(input.id ? "Client updated" : "Client added", { id });
  });
}

export async function archiveClientAction(slug: string, id: string, archived: boolean): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => ws.setClientArchived(tx, ctx, uuid.parse(id), archived));
    refresh(slug);
    return done(archived ? "Client archived" : "Client restored");
  });
}

export async function saveProjectAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const budgetType = str(fd, "budgetType") ?? "none";
    const input = z
      .object({
        id: optionalUuid,
        name: z.string().trim().min(1, "Give the project a name.").max(120),
        description: optionalText(2000),
        clientId: optionalUuid,
        color: z.enum(PROJECT_COLORS),
        rate: moneyCents,
        fixedPrice: moneyCents,
        billingType: z.enum(["hourly", "fixed"]),
        budgetHours: hoursToMinutes,
        budgetMoney: moneyCents,
        deadline: z
          .string()
          .optional()
          .transform((v) => (v ? v : null))
          .pipe(isoDate.nullable()),
        visibility: z.enum(["workspace", "members"]),
      })
      .parse({
        id: str(fd, "id"),
        name: str(fd, "name"),
        description: str(fd, "description"),
        clientId: str(fd, "clientId"),
        color: str(fd, "color") ?? "signal",
        rate: str(fd, "rate"),
        fixedPrice: str(fd, "fixedPrice"),
        billingType: str(fd, "billingType") ?? "hourly",
        budgetHours: budgetType === "hours" ? str(fd, "budgetHours") : undefined,
        budgetMoney: budgetType === "money" ? str(fd, "budgetMoney") : undefined,
        deadline: str(fd, "deadline"),
        visibility: str(fd, "visibility") ?? "workspace",
      });
    const memberIds = fd.getAll("members").filter((v): v is string => typeof v === "string" && uuid.safeParse(v).success);
    const id = await inWorkspace(slug, (tx, ctx) =>
      ws.saveProject(tx, ctx, {
        id: input.id,
        name: input.name,
        description: input.description,
        clientId: input.clientId ?? null,
        color: input.color,
        billable: bool(fd, "billable"),
        rateCents: input.rate,
        billingType: input.billingType,
        fixedPriceCents: input.fixedPrice,
        applyRateToPast: bool(fd, "applyRateToPast"),
        budgetMinutes: input.budgetHours,
        budgetCents: input.budgetMoney,
        deadline: input.deadline,
        visibility: input.visibility,
        memberIds: fd.has("membersSubmitted") ? memberIds : undefined,
      }),
    );
    refresh(slug);
    return done(input.id ? "Project updated" : "Project created", { id });
  });
}

export async function archiveProjectAction(slug: string, id: string, archived: boolean): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => ws.setProjectArchived(tx, ctx, uuid.parse(id), archived));
    refresh(slug);
    return done(archived ? "Project archived" : "Project restored");
  });
}

export async function saveTaskAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = z
      .object({
        id: optionalUuid,
        projectId: uuid,
        name: z.string().trim().min(1, "Name the task.").max(160),
        assigneeId: optionalUuid,
        estimate: hoursToMinutes,
      })
      .parse({ id: str(fd, "id"), projectId: str(fd, "projectId"), name: str(fd, "name"), assigneeId: str(fd, "assigneeId"), estimate: str(fd, "estimate") });
    await inWorkspace(slug, (tx, ctx) =>
      ws.saveTask(tx, ctx, { id: input.id, projectId: input.projectId, name: input.name, assigneeId: input.assigneeId ?? null, estimateMinutes: input.estimate }),
    );
    refresh(slug);
    return done(input.id ? "Task updated" : "Task added");
  });
}

export async function setTaskStatusAction(slug: string, id: string, status: "open" | "done"): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => ws.setTaskStatus(tx, ctx, uuid.parse(id), status));
    refresh(slug);
    return done();
  });
}

export async function deleteTaskAction(slug: string, id: string): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => ws.deleteTask(tx, ctx, uuid.parse(id)));
    refresh(slug);
    return done("Task deleted");
  });
}

/* ------------------------------------------------------------------------- */
/* Timer and entries                                                          */
/* ------------------------------------------------------------------------- */

const timerFields = z.object({
  projectId: optionalUuid,
  taskId: optionalUuid,
  description: z.string().max(2000).optional(),
  billable: z.boolean().optional(),
});

export async function timerAction(
  slug: string,
  op: "start" | "stop" | "pause" | "resume" | "update" | "switch",
  payload: { projectId?: string; taskId?: string; description?: string; billable?: boolean; clientRequestId?: string } = {},
): Promise<ActionState> {
  return runAction(async () => {
    const input = timerFields.parse({ ...payload, projectId: payload.projectId || undefined, taskId: payload.taskId || undefined });
    const res = await inWorkspace(slug, async (tx, ctx) => {
      switch (op) {
        case "start":
        case "switch":
          return time.startTimer(tx, ctx, { ...input, clientRequestId: uuid.parse(payload.clientRequestId), switchFrom: op === "switch" });
        case "stop":
          return time.stopTimer(tx, ctx);
        case "pause":
          return time.pauseTimer(tx, ctx);
        case "resume":
          return time.resumeTimer(tx, ctx);
        case "update":
          return time.updateRunning(tx, ctx, input);
      }
    });
    refresh(slug);
    const capped = res && typeof res === "object" && "capped" in res && res.capped;
    return done(capped ? "Timer stopped. It ran over 24 hours, so it was capped at 24h. Adjust the entry if needed." : undefined);
  });
}

function parseLocal(date: string | undefined, t: string | undefined, offsetMinutes: number) {
  // The browser sends wall-clock date/time plus its UTC offset; the server builds the instant.
  if (!date || !t || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(t)) return new Date(NaN);
  const utc = Date.parse(`${date}T${t}:00Z`);
  return new Date(utc + offsetMinutes * 60_000);
}

export async function saveEntryAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const offset = Number(str(fd, "tzOffset") ?? "0");
    if (!Number.isFinite(offset) || Math.abs(offset) > 16 * 60) throw new UserError("Couldn't read your time zone.");
    const date = str(fd, "date");
    const startedAt = parseLocal(date, str(fd, "start"), offset);
    let endedAt = parseLocal(date, str(fd, "end"), offset);
    // An end time earlier than the start means the entry ran past midnight.
    if (endedAt <= startedAt && str(fd, "end") !== str(fd, "start")) endedAt = new Date(endedAt.getTime() + 864e5);
    const base = timerFields.parse({
      projectId: str(fd, "projectId") || undefined,
      taskId: str(fd, "taskId") || undefined,
      description: str(fd, "description") ?? "",
      billable: bool(fd, "billable"),
    });
    const id = str(fd, "id");
    if (id) {
      await inWorkspace(slug, (tx, ctx) => time.updateEntry(tx, ctx, uuid.parse(id), { ...base, startedAt, endedAt }));
    } else {
      await inWorkspace(slug, (tx, ctx) =>
        time.createManualEntry(tx, ctx, {
          ...base,
          startedAt,
          endedAt,
          clientRequestId: uuid.parse(str(fd, "clientRequestId")),
          userId: str(fd, "userId") || undefined,
        }),
      );
    }
    refresh(slug);
    return done(id ? "Entry updated" : "Time added");
  });
}

export async function deleteEntryAction(slug: string, id: string): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => time.deleteEntry(tx, ctx, uuid.parse(id)));
    refresh(slug);
    return done("Entry deleted");
  });
}

/** Deletes one 10-minute slot of someone's time (and its screenshot and activity). */
export async function deleteSlotAction(slug: string, userId: string, slotStartIso: string): Promise<ActionState> {
  return runAction(async () => {
    const slotStart = z.string().datetime({ offset: true }).parse(slotStartIso);
    const removed = await inWorkspace(slug, (tx, ctx) => slots.deleteSlot(tx, ctx, { userId: uuid.parse(userId), slotStart: new Date(slotStart) }));
    refresh(slug);
    return done(removed > 0 ? `Removed ${Math.round(removed / 60)} min` : "Slot cleared");
  });
}

/* ------------------------------------------------------------------------- */
/* Client portal and slot comments                                            */
/* ------------------------------------------------------------------------- */

export async function decideClientWeekAction(
  slug: string,
  weekStart: string,
  status: "approved" | "changes_requested" | "undo",
  note?: string,
): Promise<ActionState> {
  return runAction(async () => {
    const s = z.enum(["approved", "changes_requested", "undo"]).parse(status);
    await inWorkspace(slug, (tx, ctx) => portal.decideClientWeek(tx, ctx, { weekStart: isoDate.parse(weekStart), status: s, note: note?.slice(0, 1000) }));
    refresh(slug);
    return done(s === "approved" ? "Week approved. The team has been told." : s === "undo" ? "Decision withdrawn" : "Sent to the team with your note");
  });
}

export async function addSlotCommentAction(
  slug: string,
  userId: string,
  slotStartIso: string,
  kind: "comment" | "removal_request",
  body: string,
): Promise<ActionState> {
  return runAction(async () => {
    const slotStart = z.string().datetime({ offset: true }).parse(slotStartIso);
    const k = z.enum(["comment", "removal_request"]).parse(kind);
    await inWorkspace(slug, (tx, ctx) =>
      slotComments.addSlotComment(tx, ctx, { userId: uuid.parse(userId), slotStart: new Date(slotStart), kind: k, body: z.string().max(2000).parse(body) }),
    );
    refresh(slug, "/timeline");
    return done(k === "removal_request" ? "Removal requested. They've been told." : "Comment posted");
  });
}

export async function resolveSlotRequestAction(slug: string, id: string, outcome: "removed" | "kept", reply?: string): Promise<ActionState> {
  return runAction(async () => {
    const o = z.enum(["removed", "kept"]).parse(outcome);
    const removed = await inWorkspace(slug, (tx, ctx) => slotComments.resolveRemovalRequest(tx, ctx, { id: uuid.parse(id), outcome: o, reply: reply?.slice(0, 2000) }));
    refresh(slug);
    return done(o === "removed" ? `Removed ${Math.round(removed / 60)} min` : "Kept. They'll see your reply.");
  });
}

export async function deleteSlotCommentAction(slug: string, id: string): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => slotComments.deleteSlotComment(tx, ctx, uuid.parse(id)));
    refresh(slug, "/timeline");
    return done("Comment deleted");
  });
}

/* ------------------------------------------------------------------------- */
/* Invoices                                                                   */
/* ------------------------------------------------------------------------- */

export async function createInvoiceAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = z
      .object({ clientId: uuid, from: isoDate, to: isoDate, onlyApproved: z.boolean() })
      .parse({ clientId: str(fd, "clientId"), from: str(fd, "from"), to: str(fd, "to"), onlyApproved: bool(fd, "onlyApproved") });
    const id = await inWorkspace(slug, (tx, ctx) => invoices.createInvoice(tx, ctx, input));
    refresh(slug, "/invoices");
    redirect(`/app/${slug}/invoices/${id}`);
  });
}

const draftSchema = z.object({
  issueDate: isoDate,
  dueDate: isoDate,
  discountCents: z.number().int().min(0).max(1e12),
  taxBp: z.number().int().min(0).max(10000),
  notes: z.string().max(2000).nullable(),
  lines: z
    .array(
      z.object({
        kind: z.enum(["hours", "fixed", "custom"]),
        projectId: z.string().uuid().nullable(),
        description: z.string().max(500),
        quantity: z.number().min(-1e6).max(1e6),
        unitCents: z.number().int().min(-1e10).max(1e10),
      }),
    )
    .max(200),
});

export async function saveInvoiceAction(slug: string, id: string, input: unknown): Promise<ActionState> {
  return runAction(async () => {
    const data = draftSchema.parse(input);
    await inWorkspace(slug, (tx, ctx) => invoices.saveDraft(tx, ctx, uuid.parse(id), data));
    refresh(slug, "/invoices");
    return done("Draft saved");
  });
}

export async function invoiceStatusAction(slug: string, id: string, op: "issue" | "paid" | "unpaid" | "void" | "delete"): Promise<ActionState> {
  return runAction(async () => {
    const o = z.enum(["issue", "paid", "unpaid", "void", "delete"]).parse(op);
    const invoiceId = uuid.parse(id);
    const msg = await inWorkspace(slug, async (tx, ctx) => {
      if (o === "issue") return `Invoice ${await invoices.issueInvoice(tx, ctx, invoiceId)} issued`;
      if (o === "paid") return (await invoices.setPaid(tx, ctx, invoiceId, true), "Marked paid");
      if (o === "unpaid") return (await invoices.setPaid(tx, ctx, invoiceId, false), "Marked unpaid");
      if (o === "void") return (await invoices.voidInvoice(tx, ctx, invoiceId), "Invoice voided. Its time can be billed again.");
      await invoices.deleteDraft(tx, ctx, invoiceId);
      return "Draft deleted";
    });
    refresh(slug, "/invoices");
    if (o === "delete") redirect(`/app/${slug}/invoices`);
    return done(msg);
  });
}

export async function continueEntryAction(slug: string, entryId: string, clientRequestId: string): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, async (tx, ctx) => {
      const e = await tx.one<{ project_id: string | null; task_id: string | null; description: string; billable: boolean }>(
        `SELECT project_id, task_id, description, billable FROM time_entries WHERE id = $1 AND workspace_id = $2 AND user_id = $3`,
        [uuid.parse(entryId), ctx.workspace.id, ctx.userId],
      );
      if (!e) throw new UserError("That entry isn't yours to continue.");
      return time.startTimer(tx, ctx, {
        projectId: e.project_id,
        taskId: e.task_id,
        description: e.description,
        billable: e.billable,
        clientRequestId: uuid.parse(clientRequestId),
        switchFrom: true,
      });
    });
    refresh(slug);
    return done("Timer started");
  });
}

/* ------------------------------------------------------------------------- */
/* Timesheets                                                                 */
/* ------------------------------------------------------------------------- */

export async function submitTimesheetAction(slug: string, weekStart: string): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => time.submitTimesheet(tx, ctx, isoDate.parse(weekStart)));
    refresh(slug, "/timesheets");
    return done("Timesheet submitted for review");
  });
}

export async function reviewTimesheetAction(
  slug: string,
  userId: string,
  weekStart: string,
  decision: "approved" | "rejected" | "reopen",
  note?: string,
): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) =>
      time.reviewTimesheet(tx, ctx, { userId: uuid.parse(userId), weekStart: isoDate.parse(weekStart), decision, note: note?.slice(0, 500) }),
    );
    refresh(slug, "/timesheets");
    return done(decision === "approved" ? "Timesheet approved" : decision === "rejected" ? "Sent back with your note" : "Week reopened");
  });
}

/* ------------------------------------------------------------------------- */
/* Share links                                                                */
/* ------------------------------------------------------------------------- */

export async function createShareAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = z
      .object({
        title: z.string().trim().min(1, "Give the report a title.").max(120),
        clientId: optionalUuid,
        projectId: optionalUuid,
        period: z.enum(["range", "all"]),
        dateFrom: isoDate.optional(),
        dateTo: isoDate.optional(),
        password: z
          .string()
          .max(200)
          .optional()
          .transform((v) => (v ? v : null))
          .pipe(z.string().min(6, "Use at least 6 characters.").nullable()),
        expires: z.enum(["7", "30", "90", "never"]),
      })
      .parse({
        title: str(fd, "title"),
        clientId: str(fd, "clientId"),
        projectId: str(fd, "projectId"),
        period: str(fd, "period") === "all" ? "all" : "range",
        dateFrom: str(fd, "dateFrom") || undefined,
        dateTo: str(fd, "dateTo") || undefined,
        password: str(fd, "password"),
        expires: str(fd, "expires") ?? "30",
      });
    const allTime = input.period === "all";
    if (!allTime && (!input.dateFrom || !input.dateTo)) throw new UserError("Choose the dates, or pick All time.", input.dateFrom ? "dateTo" : "dateFrom");
    const res = await inWorkspace(slug, (tx, ctx) =>
      share.createShareLink(tx, ctx, {
        ...input,
        allTime,
        dateFrom: input.dateFrom ?? "",
        dateTo: input.dateTo ?? "",
        showMembers: bool(fd, "showMembers"),
        showDescriptions: bool(fd, "showDescriptions"),
        showAmounts: bool(fd, "showAmounts"),
        showScreenshots: bool(fd, "showScreenshots"),
        showActivity: bool(fd, "showActivity"),
        showApps: bool(fd, "showApps"),
        expiresInDays: input.expires === "never" ? null : Number(input.expires),
      }),
    );
    refresh(slug, "/reports");
    return done("Share link created", { url: `${appUrl()}/r/${res.token}` });
  });
}

export async function updateShareAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const expires = z.enum(["keep", "7", "30", "90", "365", "never"]).parse(str(fd, "expires") ?? "keep");
    await inWorkspace(slug, (tx, ctx) =>
      share.updateShareLinkVisibility(tx, ctx, uuid.parse(id), {
        expiresInDays: expires === "keep" ? undefined : expires === "never" ? null : Number(expires),
        showMembers: bool(fd, "showMembers"),
        showDescriptions: bool(fd, "showDescriptions"),
        showAmounts: bool(fd, "showAmounts"),
        showScreenshots: bool(fd, "showScreenshots"),
        showActivity: bool(fd, "showActivity"),
        showApps: bool(fd, "showApps"),
      }),
    );
    refresh(slug, "/reports");
    return done("Saved. The client sees the change next time they open or refresh the link.");
  });
}

/** The full address of a link again, for "Copy link". */
export async function shareLinkUrlAction(slug: string, id: string): Promise<ActionState> {
  return runAction(async () => {
    const token = await inWorkspace(slug, (tx, ctx) => share.revealShareToken(tx, ctx, uuid.parse(id)));
    return done("Link copied", { url: `${appUrl()}/r/${token}` });
  });
}

export async function revokeShareAction(slug: string, id: string): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => share.revokeShareLink(tx, ctx, uuid.parse(id)));
    refresh(slug, "/reports");
    return done("Link revoked. It stops working immediately.");
  });
}

/* ------------------------------------------------------------------------- */
/* Screen captures                                                            */
/* ------------------------------------------------------------------------- */

export async function deleteScreenshotAction(slug: string, id: string): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => shots.deleteScreenshot(tx, ctx, uuid.parse(id)));
    refresh(slug, "/captures");
    return done("Capture deleted");
  });
}

/* ------------------------------------------------------------------------- */
/* Notifications                                                              */
/* ------------------------------------------------------------------------- */

export async function markNotificationsReadAction(slug: string): Promise<ActionState> {
  return runAction(async () => {
    await inWorkspace(slug, (tx, ctx) => markAllRead(tx, ctx.userId, ctx.workspace.id));
    refresh(slug);
    return done();
  });
}

/* ------------------------------------------------------------------------- */
/* Account                                                                    */
/* ------------------------------------------------------------------------- */

export async function updateProfileAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireUser();
    const input = z
      .object({ name: personName, timezone: tzSchema, theme: z.enum(["system", "light", "dark"]) })
      .parse({ name: str(fd, "name"), timezone: str(fd, "timezone"), theme: str(fd, "theme") ?? "system" });
    await withUser(user.id, (tx) =>
      tx.q(`UPDATE users SET name=$2, timezone=$3, theme=$4, updated_at=now() WHERE id=$1`, [user.id, input.name, input.timezone, input.theme]),
    );
    revalidatePath("/app", "layout");
    return done("Profile saved");
  });
}

export async function emailPrefsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireUser();
    const on = bool(fd, "emailNotifications");
    await withUser(user.id, (tx) => tx.q(`UPDATE users SET email_notifications = $2, updated_at = now() WHERE id = $1`, [user.id, on]));
    revalidatePath("/app/account");
    return done(on ? "You'll get email copies" : "Email copies are off");
  });
}

export async function changePasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireUser();
    const next = passwordSchema.parse(str(fd, "next"));
    if (next !== str(fd, "confirm")) throw new UserError("The new passwords don't match.", "confirm");
    await changePassword(user.id, str(fd, "current") ?? "", next, await requestMeta());
    await destroyAllSessions(user.id, true);
    return done("Password changed. Other devices were signed out.");
  });
}

export async function signOutEverywhereAction(): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireUser();
    await destroyAllSessions(user.id, true);
    return done("Signed out of all other devices");
  });
}

/**
 * Deletes the account: personal data is removed, the email is released, and
 * time already recorded in shared workspaces stays with that workspace under
 * "Deleted user". Owners must delete or hand over their workspaces first.
 */
export async function deleteAccountAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireUser();
    const pw = await withSystem((tx) => tx.one<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id=$1`, [user.id]));
    if (!(await verifyPassword(str(fd, "password") ?? "", pw?.password_hash))) throw new UserError("That password is incorrect.", "password");
    await withSystem(async (tx) => {
      const owned = await tx.q<{ name: string; members: number }>(
        `SELECT w.name, (SELECT count(*)::int FROM memberships m WHERE m.workspace_id = w.id) AS members FROM workspaces w WHERE w.owner_id = $1`,
        [user.id],
      );
      const shared = owned.filter((w) => w.members > 1);
      if (shared.length) {
        throw new UserError(`You own ${shared.map((w) => `"${w.name}"`).join(", ")} with other people in it. Delete those workspaces first.`);
      }
      await tx.q(`DELETE FROM workspaces WHERE owner_id = $1`, [user.id]); // solo workspaces
      await tx.q(`DELETE FROM sessions WHERE user_id = $1`, [user.id]);
      await tx.q(`DELETE FROM email_tokens WHERE user_id = $1`, [user.id]);
      await tx.q(`DELETE FROM screenshots WHERE user_id = $1`, [user.id]);
      await tx.q(`DELETE FROM notifications WHERE user_id = $1`, [user.id]);
      // Stop any running timer so time doesn't keep accruing after deletion.
      await tx.q(
        `UPDATE time_entries
            SET paused_seconds = paused_seconds + CASE WHEN pause_started_at IS NOT NULL
                  THEN floor(greatest(0, extract(epoch FROM (least(now(), started_at + interval '24 hours') - pause_started_at))))::int ELSE 0 END,
                pause_started_at = NULL,
                ended_at = greatest(started_at + interval '1 second', date_trunc('second', least(now(), started_at + interval '24 hours'))),
                updated_at = now()
          WHERE user_id = $1 AND ended_at IS NULL AND deleted_at IS NULL`,
        [user.id],
      );
      await tx.q(`UPDATE memberships SET status = 'deactivated' WHERE user_id = $1`, [user.id]);
      await tx.q(
        `UPDATE users SET email = 'deleted-' || id || '@deleted.invalid', name = 'Deleted user', password_hash = NULL,
                deleted_at = now(), updated_at = now() WHERE id = $1`,
        [user.id],
      );
      await audit(tx, { actorId: user.id, action: "account.deleted" });
    });
    await destroySession();
    redirect("/?account=deleted");
  });
}

/* ------------------------------------------------------------------------- */
/* Desktop app devices                                                        */
/* ------------------------------------------------------------------------- */

/** Approve or decline a desktop app sign-in shown at /device. */
export async function decideDeviceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireUser("/device");
    const approve = str(fd, "decision") === "approve";
    const res = await devices.decideDeviceCode(user.id, str(fd, "code") ?? "", approve, await requestMeta());
    return {
      ok: true,
      at: Date.now(),
      data: { approved: approve, deviceName: res.deviceName },
    };
  });
}

/** Sign a desktop app out from Account → Devices. */
export async function revokeDeviceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireUser("/app/account");
    const id = z.string().uuid().parse(str(fd, "id"));
    const row = await devices.revokeDevice(user.id, id, { ipHash: (await requestMeta()).ipHash, by: "web" });
    revalidatePath("/app/account");
    return { ok: true, at: Date.now(), message: `Signed out ${row.name}.` };
  });
}

/* ------------------------------------------------------------------------- */
/* Dashboard                                                                  */
/* ------------------------------------------------------------------------- */

/** Hide the "Get set up" checklist in this workspace, on this browser. */
export async function hideSetupAction(slug: string): Promise<void> {
  if (!/^[a-z0-9-]{1,64}$/.test(slug)) return;
  const { cookies } = await import("next/headers");
  const jar = await cookies();
  jar.set(`hp_setup_hidden_${slug}`, "1", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  refresh(slug, "");
}
