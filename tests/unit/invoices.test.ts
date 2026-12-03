import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, addMember, asUser, rid } from "./helpers";
import { withSystem } from "@/server/db/context";
import { saveClient, saveProject, updateWorkspace, updateWorkspaceExtras } from "@/server/services/workspace";
import { createManualEntry, deleteEntry } from "@/server/services/time";
import { deleteSlot } from "@/server/services/slots";
import { decideClientWeek } from "@/server/services/client-portal";
import { createInvoice, deleteDraft, getInvoice, issueInvoice, listInvoices, readyToBill, saveDraft, setPaid, voidInvoice } from "@/server/services/invoices";
import { addDays, weekStartOf } from "@/lib/format";

beforeAll(async () => {
  await setupDb();
});

// Work three days ago, on whole hours (UTC workspace).
const d0 = new Date();
d0.setUTCDate(d0.getUTCDate() - 3);
const at = (h: number, m = 0) => new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate(), h, m));
const day = at(0).toISOString().slice(0, 10);
const today = new Date().toISOString().slice(0, 10);
const base = { color: "signal", billable: true, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" as const };

async function setup() {
  const owner = await makeUser("Owner");
  const slug = await makeWorkspace(owner.id, "Bill");
  const acme = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Acme" }));
  const other = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Other" }));
  const hourly = await asUser(owner.id, slug, (tx, ctx) => saveProject(tx, ctx, { ...base, name: "Support", clientId: acme, rateCents: 10000 }));
  const fixed = await asUser(owner.id, slug, (tx, ctx) =>
    saveProject(tx, ctx, { ...base, name: "Website", clientId: acme, rateCents: null, billingType: "fixed", fixedPriceCents: 250000 }),
  );
  const member = await makeUser("Mina");
  await addMember(slug, member.id, "member");
  const viewer = await makeUser("Ada Acme");
  await addMember(slug, viewer.id, "client_viewer", acme);
  const otherViewer = await makeUser("Olly Other");
  await addMember(slug, otherViewer.id, "client_viewer", other);
  const entry = (projectId: string, h1: number, h2: number, billable = true) =>
    asUser(member.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId, startedAt: at(h1), endedAt: at(h2), billable, clientRequestId: rid() }));
  await entry(hourly, 9, 11);
  await entry(hourly, 11, 12, false); // non-billable: never invoiced
  await entry(fixed, 13, 14);
  return { owner, slug, acme, other, hourly, fixed, member, viewer, otherViewer };
}

const entryIds = (slug: string, invoiceId: string) =>
  withSystem((tx) => tx.q<{ id: string }>(`SELECT id FROM time_entries WHERE invoice_id = $1`, [invoiceId])).then((r) => r.map((x) => x.id));

describe("invoices", () => {
  it("builds a draft from unbilled billable time: hours by project and rate, fixed price once", async () => {
    const s = await setup();
    const ready = await asUser(s.owner.id, s.slug, (tx, ctx) => readyToBill(tx, ctx));
    expect(ready.map((r) => [r.client_name, r.seconds, r.amount_cents, r.fixed_cents])).toEqual([["Acme", 3 * 3600, 20000, 250000]]);

    const id = await asUser(s.owner.id, s.slug, (tx, ctx) => createInvoice(tx, ctx, { clientId: s.acme, from: day, to: day }));
    const { invoice, lines } = await asUser(s.owner.id, s.slug, (tx, ctx) => getInvoice(tx, ctx, id));
    expect(invoice.status).toBe("draft");
    expect(invoice.number).toBeNull();
    expect(lines.map((l) => [l.kind, l.quantity, l.unit_cents, l.amount_cents])).toEqual([
      ["hours", 2, 10000, 20000],
      ["fixed", 1, 250000, 250000],
    ]);
    expect(invoice.total_cents).toBe(270000);
    expect(await entryIds(s.slug, id)).toHaveLength(2);

    // Nothing is billed twice.
    await expect(asUser(s.owner.id, s.slug, (tx, ctx) => createInvoice(tx, ctx, { clientId: s.acme, from: day, to: day }))).rejects.toThrow(/Nothing unbilled/);
    expect(await asUser(s.owner.id, s.slug, (tx, ctx) => readyToBill(tx, ctx))).toEqual([]);
  });

  it("locks billed time until the draft is deleted", async () => {
    const s = await setup();
    const id = await asUser(s.owner.id, s.slug, (tx, ctx) => createInvoice(tx, ctx, { clientId: s.acme, from: day, to: day }));
    const [billed] = await entryIds(s.slug, id);
    await expect(asUser(s.owner.id, s.slug, (tx, ctx) => deleteEntry(tx, ctx, billed))).rejects.toThrow(/billed on a draft invoice/);
    await expect(asUser(s.owner.id, s.slug, (tx, ctx) => deleteSlot(tx, ctx, { userId: s.member.id, slotStart: at(9, 10) }))).rejects.toThrow(/on an invoice/);
    await asUser(s.owner.id, s.slug, (tx, ctx) => deleteDraft(tx, ctx, id));
    expect(await entryIds(s.slug, id)).toEqual([]);
    expect((await asUser(s.owner.id, s.slug, (tx, ctx) => readyToBill(tx, ctx))).length).toBe(1);
  });

  it("edits a draft with discount and tax, then issues it with the next number", async () => {
    const s = await setup();
    await asUser(s.owner.id, s.slug, (tx, ctx) => updateWorkspaceExtras(tx, ctx, { invoicePrefix: "AC-", invoiceNextNumber: 41 }));
    const id = await asUser(s.owner.id, s.slug, (tx, ctx) => createInvoice(tx, ctx, { clientId: s.acme, from: day, to: day }));
    await asUser(s.owner.id, s.slug, (tx, ctx) =>
      saveDraft(tx, ctx, id, {
        issueDate: today,
        dueDate: addDays(today, 30),
        discountCents: 20000,
        taxBp: 1000,
        notes: "Thanks!",
        lines: [
          { kind: "hours", projectId: s.hourly, description: "Support: 2 hours", quantity: 2, unitCents: 10000 },
          { kind: "custom", projectId: null, description: "Hosting", quantity: 3, unitCents: 1500 },
        ],
      }),
    );
    let { invoice } = await asUser(s.owner.id, s.slug, (tx, ctx) => getInvoice(tx, ctx, id));
    expect([invoice.subtotal_cents, invoice.discount_cents, invoice.tax_cents, invoice.total_cents]).toEqual([24500, 20000, 450, 4950]);

    // Client viewers don't see drafts.
    expect(await asUser(s.viewer.id, s.slug, (tx, ctx) => listInvoices(tx, ctx))).toEqual([]);
    await expect(asUser(s.viewer.id, s.slug, (tx, ctx) => getInvoice(tx, ctx, id))).rejects.toThrow(/doesn't exist/);

    const number = await asUser(s.owner.id, s.slug, (tx, ctx) => issueInvoice(tx, ctx, id));
    expect(number).toBe("AC-0041");
    ({ invoice } = await asUser(s.owner.id, s.slug, (tx, ctx) => getInvoice(tx, ctx, id)));
    expect(invoice.status).toBe("sent");
    await expect(asUser(s.owner.id, s.slug, (tx, ctx) => saveDraft(tx, ctx, id, { issueDate: today, dueDate: today, discountCents: 0, taxBp: 0, notes: null, lines: [] }))).rejects.toThrow(/Only drafts/);

    // The right client sees it, and is told; the other client and members don't.
    expect((await asUser(s.viewer.id, s.slug, (tx, ctx) => listInvoices(tx, ctx))).map((i) => i.number)).toEqual(["AC-0041"]);
    const told = await withSystem((tx) => tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND kind = 'invoice_sent'`, [s.viewer.id]));
    expect(told!.n).toBe(1);
    expect(await asUser(s.otherViewer.id, s.slug, (tx, ctx) => listInvoices(tx, ctx))).toEqual([]);
    await expect(asUser(s.otherViewer.id, s.slug, (tx, ctx) => getInvoice(tx, ctx, id))).rejects.toThrow(/doesn't exist/);
    await expect(asUser(s.member.id, s.slug, (tx, ctx) => listInvoices(tx, ctx))).rejects.toThrow(/permission/);

    // Client viewers lose invoices when the workspace stops sharing amounts.
    await asUser(s.owner.id, s.slug, (tx, ctx) => updateWorkspace(tx, ctx, { clientPortalAmounts: false }));
    await expect(asUser(s.viewer.id, s.slug, (tx, ctx) => listInvoices(tx, ctx))).rejects.toThrow(/permission/);
  });

  it("pays, unpays and voids; voiding frees the time to bill again", async () => {
    const s = await setup();
    const id = await asUser(s.owner.id, s.slug, (tx, ctx) => createInvoice(tx, ctx, { clientId: s.acme, from: day, to: day }));
    await expect(asUser(s.owner.id, s.slug, (tx, ctx) => setPaid(tx, ctx, id, true))).rejects.toThrow(/Issue the invoice/);
    await asUser(s.owner.id, s.slug, (tx, ctx) => issueInvoice(tx, ctx, id));
    await asUser(s.owner.id, s.slug, (tx, ctx) => setPaid(tx, ctx, id, true));
    await expect(asUser(s.owner.id, s.slug, (tx, ctx) => voidInvoice(tx, ctx, id))).rejects.toThrow(/unpaid first/);
    await asUser(s.owner.id, s.slug, (tx, ctx) => setPaid(tx, ctx, id, false));
    await asUser(s.owner.id, s.slug, (tx, ctx) => voidInvoice(tx, ctx, id));
    expect(await entryIds(s.slug, id)).toEqual([]);
    const again = await asUser(s.owner.id, s.slug, (tx, ctx) => createInvoice(tx, ctx, { clientId: s.acme, from: day, to: day }));
    const { invoice } = await asUser(s.owner.id, s.slug, (tx, ctx) => getInvoice(tx, ctx, again));
    expect(invoice.total_cents).toBe(270000);
  });

  it("can bill only the weeks the client approved (fixed prices aren't tied to a week)", async () => {
    const s = await setup();
    const first = await asUser(s.owner.id, s.slug, (tx, ctx) => createInvoice(tx, ctx, { clientId: s.acme, from: day, to: day, onlyApproved: true }));
    let { lines } = await asUser(s.owner.id, s.slug, (tx, ctx) => getInvoice(tx, ctx, first));
    expect(lines.map((l) => l.kind)).toEqual(["fixed"]);
    await asUser(s.owner.id, s.slug, (tx, ctx) => deleteDraft(tx, ctx, first));

    await asUser(s.viewer.id, s.slug, (tx, ctx) => decideClientWeek(tx, ctx, { weekStart: weekStartOf(day, 1), status: "approved" }));
    const id = await asUser(s.owner.id, s.slug, (tx, ctx) => createInvoice(tx, ctx, { clientId: s.acme, from: day, to: day, onlyApproved: true }));
    ({ lines } = await asUser(s.owner.id, s.slug, (tx, ctx) => getInvoice(tx, ctx, id)));
    expect(lines.map((l) => [l.kind, l.amount_cents])).toEqual([
      ["hours", 20000],
      ["fixed", 250000],
    ]);
  });

  it("only managers create invoices", async () => {
    const s = await setup();
    await expect(asUser(s.member.id, s.slug, (tx, ctx) => createInvoice(tx, ctx, { clientId: s.acme, from: day, to: day }))).rejects.toThrow(/permission/);
    await expect(asUser(s.viewer.id, s.slug, (tx, ctx) => createInvoice(tx, ctx, { clientId: s.acme, from: day, to: day }))).rejects.toThrow(/permission/);
  });
});
