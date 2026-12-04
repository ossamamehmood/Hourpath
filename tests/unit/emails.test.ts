import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setupDb, makeUser, makeWorkspace, asUser } from "./helpers";
import { withSystem } from "@/server/db/context";
import { flushNotificationEmails, notify } from "@/server/services/notifications";
import { TEMPLATES, SAMPLE_TITLES, notificationEmail } from "@/server/email-templates";
import { render, sendEmail, emailProvider } from "@/server/email";

const smtpSent: Record<string, unknown>[] = [];
const smtpOptions: Record<string, unknown>[] = [];
vi.mock("nodemailer", () => ({
  createTransport: (opts: Record<string, unknown>) => {
    smtpOptions.push(opts);
    return { sendMail: async (m: Record<string, unknown>) => (smtpSent.push(m), { messageId: "<m1@gmail>" }) };
  },
}));

beforeAll(async () => {
  await setupDb();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.RESEND_API_KEY;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
});

describe("notification emails", () => {
  it("every template has a sample, and renders with the lime button and an escaped heading", () => {
    expect(Object.keys(SAMPLE_TITLES).sort()).toEqual(Object.keys(TEMPLATES).sort());
    const mail = notificationEmail({ kind: "invoice_sent", title: "Invoice <b>INV-1</b> is ready", href: "/app/x/invoices/1", workspace: "Studio", to: "a@b.test", baseUrl: "https://example.test" })!;
    expect(mail.cta?.href).toBe("https://example.test/app/x/invoices/1");
    const html = render(mail);
    expect(html).toContain("Invoice &lt;b&gt;INV-1&lt;/b&gt; is ready");
    expect(html).toContain("#c3ea3b");
    expect(notificationEmail({ kind: "unknown", title: "x", href: null, workspace: "S", to: "a@b.test", baseUrl: "https://e.test" })).toBeNull();
  });

  it("does nothing until email is set up, then sends each notification once and respects the opt-out", async () => {
    const owner = await makeUser("Owner");
    const slug = await makeWorkspace(owner.id, "Mail");
    const quiet = await makeUser("Quiet");
    await withSystem((tx) => tx.q(`UPDATE users SET email_notifications = false WHERE id = $1`, [quiet.id]));
    const ws = await asUser(owner.id, slug, async (_tx, ctx) => ctx.workspace.id);
    await withSystem(async (tx) => {
      await notify(tx, { workspaceId: ws, userId: owner.id, kind: "budget_warning", title: "Logo is at 80% of its 10h budget", href: `/app/${slug}/projects/1` });
      await notify(tx, { workspaceId: ws, userId: quiet.id, kind: "budget_warning", title: "Logo is at 80% of its 10h budget" });
    });

    expect(await withSystem((tx) => flushNotificationEmails(tx))).toEqual({ sent: 0 });
    const unsent = await withSystem((tx) => tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM notifications WHERE workspace_id = $1 AND emailed_at IS NULL`, [ws]));
    expect(unsent!.n).toBe(2);

    process.env.RESEND_API_KEY = "re_test";
    const sent: { to: string[]; subject: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: { body: string }) => {
        sent.push(JSON.parse(init.body));
        return new Response(JSON.stringify({ id: "em_1" }), { status: 200 });
      }),
    );
    await withSystem((tx) => flushNotificationEmails(tx));
    await withSystem((tx) => flushNotificationEmails(tx));
    const mine = sent.filter((m) => m.to[0] === owner.email || m.to[0] === quiet.email);
    expect(mine).toEqual([expect.objectContaining({ to: [owner.email], subject: "Logo is at 80% of its 10h budget" })]);
  });

  it("sends through Gmail with an app password when no Resend key is set", async () => {
    expect(emailProvider()).toBeNull();
    process.env.SMTP_USER = "studio.hourpath@gmail.com";
    process.env.SMTP_PASS = "abcd efgh ijkl mnop";
    expect(emailProvider()).toBe("smtp");
    const res = await sendEmail({ to: "client@example.test", subject: "Hi", heading: "Hello", body: "Body", cta: { label: "Open", href: "https://e.test/x" } });
    expect(res).toEqual({ ok: true, id: "<m1@gmail>" });
    expect(smtpOptions[0]).toMatchObject({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: "studio.hourpath@gmail.com", pass: "abcdefghijklmnop" } });
    expect(smtpSent[0]).toMatchObject({ from: "HourPath <studio.hourpath@gmail.com>", to: "client@example.test", subject: "Hi" });
    expect(String(smtpSent[0].text)).toContain("Open: https://e.test/x");
    process.env.RESEND_API_KEY = "re_test";
    expect(emailProvider()).toBe("resend");
  });
});
