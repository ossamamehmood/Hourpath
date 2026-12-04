import "server-only";
import type { Email } from "./email";
import { ROLE_HINT, ROLE_LABEL, type Role } from "@/lib/roles";

/**
 * Email copies of in-app notifications. Every notification kind has a
 * subject, a short body and a button label; the title written by the event
 * is the heading. Adding a kind here is all it takes to email it.
 */
type Copy = { subject: (title: string, ws: string) => string; body: string; cta: string };

const same = (title: string) => title;

export const TEMPLATES: Record<string, Copy> = {
  client_approved: { subject: same, body: "Your client signed off this week's hours in their portal. It's ready to invoice.", cta: "Open the client" },
  client_changes_requested: { subject: same, body: "Your client asked for changes before they approve this week. Their note is above.", cta: "See the week" },
  slot_comment: { subject: same, body: "Reply on the slot so everyone sees the answer in one place.", cta: "Open the slot" },
  slot_removal_requested: {
    subject: same,
    body: "Someone asked for this 10-minute slot to be taken off. The person who tracked it, or a manager, can remove the time or keep it with a reply.",
    cta: "Review the request",
  },
  slot_removal_removed: { subject: same, body: "The time is gone from the timesheet and reports.", cta: "Open the timeline" },
  slot_removal_kept: { subject: same, body: "The time stays on the timesheet. The reply is on the slot.", cta: "Open the slot" },
  invoice_sent: { subject: same, body: "You can view it and download a PDF from your client portal.", cta: "View the invoice" },
  timesheet_submitted: { subject: same, body: "Approve it or send it back with a note.", cta: "Review timesheets" },
  timesheet_approved: { subject: same, body: "That week is locked now. Nothing else to do.", cta: "Open your timesheet" },
  timesheet_rejected: { subject: same, body: "Fix the entries, then submit the week again.", cta: "Open your timesheet" },
  budget_warning: { subject: same, body: "Worth a look before the work runs past what was agreed.", cta: "Open the project" },
  budget_over: { subject: same, body: "Time on this project now goes past its budget. Talk to the client or raise the budget.", cta: "Open the project" },
  timer_long: { subject: (t) => t, body: "If you stopped working a while ago, stop the timer and trim the entry so the hours stay right.", cta: "Open the timer" },
  timer_autostopped: { subject: (t) => t, body: "Your workspace stops timers left running too long. Fix the end time if you stopped earlier.", cta: "Open your time" },
  weekly_digest: { subject: same, body: "Here's last week on your projects. Approve the hours, or ask for changes, from your portal.", cta: "Review the week" },
  timesheet_reminder: { subject: same, body: "Check your entries and submit the week so it can be approved.", cta: "Open your timesheet" },
  task_assigned: { subject: same, body: "It's on the project now. Start the timer on it when you pick it up.", cta: "Open the project" },
  member_joined: { subject: same, body: "They can start right away. Change their role or rate any time from the Team page.", cta: "Open the team" },
  member_left: { subject: same, body: "Their tracked time stays in the workspace. You can invite them again whenever you like.", cta: "Open the team" },
  role_changed: { subject: same, body: "What you can see and do in the workspace changed with it. Ask an admin if this looks wrong.", cta: "Open the workspace" },
  ownership_transferred: { subject: same, body: "You have full control now, including settings, billing details and deleting the workspace. The previous owner is an admin.", cta: "Open settings" },
};

/** The invitation email, used by invites and by the preview in Settings. */
export function invitationEmail(i: { to: string; inviter: string; workspace: string; role: Role; clientName?: string | null; link: string }): Email {
  const what = i.role === "client_viewer" && i.clientName ? `${ROLE_HINT[i.role]} You'll see ${i.clientName}'s work.` : ROLE_HINT[i.role];
  return {
    to: i.to,
    subject: `${i.inviter} invited you to ${i.workspace} on HourPath`,
    heading: `Join ${i.workspace} on HourPath`,
    body: `${i.inviter} invited you as ${ROLE_LABEL[i.role].toLowerCase()}. ${what} Sign up or sign in with ${i.to} so the invitation finds you. It's valid for 7 days, and the role can be changed later by the workspace admin.`,
    cta: { label: "Accept invitation", href: i.link },
    footer: "You got this because someone invited this address to HourPath. If you weren't expecting it, you can ignore it.",
  };
}

/** The email for one notification, or null for kinds that stay in the app. */
export function notificationEmail(n: { kind: string; title: string; href: string | null; workspace: string; to: string; baseUrl: string }): Email | null {
  const t = TEMPLATES[n.kind];
  if (!t) return null;
  const href = n.href ? `${n.baseUrl}${n.href.startsWith("/") ? n.href : `/${n.href}`}` : `${n.baseUrl}/app`;
  return {
    to: n.to,
    subject: `${t.subject(n.title, n.workspace)}`.slice(0, 180),
    heading: n.title,
    body: t.body,
    cta: { label: t.cta, href },
    footer: `You're getting this from ${n.workspace} on HourPath. Turn email copies off in Account settings; they'll still show in the app.`,
  };
}

/** Sample titles for the template previews in Settings. */
export const SAMPLE_TITLES: Record<string, string> = {
  client_approved: "Harbor & Pine approved the hours for the week of Nov 30",
  client_changes_requested: "Harbor & Pine asked for changes to the week of Nov 30: Tuesday looks high",
  slot_comment: "Elena Brooks commented on the slot at Dec 2, 10:10 AM: Can we try the darker green?",
  slot_removal_requested: "Elena Brooks asked to remove the slot at Dec 2, 3:40 PM: Looks like another client's call",
  slot_removal_removed: "The slot at Dec 2, 3:40 PM was removed, as you asked",
  slot_removal_kept: "The slot at Dec 2, 3:40 PM was kept: I was on your kickoff call",
  invoice_sent: "Invoice INV-0042 from Northwind Studio is ready",
  timesheet_submitted: "A timesheet for the week of 2026-11-30 is waiting for review",
  timesheet_approved: "Your timesheet for the week of 2026-11-30 was approved",
  timesheet_rejected: "Your timesheet for the week of 2026-11-30 was rejected: Please add descriptions",
  budget_warning: "Brand refresh is at 82% of its 120h budget",
  budget_over: "Brand refresh has used its whole 120h budget (104%)",
  timer_long: "Your timer on Website rebuild has been running over 10 hours. Still working?",
  timer_autostopped: "Your timer on Website rebuild ran 12 hours, so it was stopped. Check the entry if you stopped earlier.",
  weekly_digest: "37h 53m on Harbor & Pine's projects last week",
  timesheet_reminder: "Submit your timesheet for the week of 2026-11-30",
  task_assigned: "New task: Homepage hero copy",
  member_joined: "elena@harborpine.com joined Northwind Studio as client viewer",
  member_left: "Sam Rivera left Northwind Studio",
  role_changed: "Your role in Northwind Studio is now project manager",
  ownership_transferred: "You're now the owner of Northwind Studio",
};
