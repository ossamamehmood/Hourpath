import "server-only";

export type Email = {
  to: string;
  subject: string;
  heading: string;
  body: string;
  cta?: { label: string; href: string };
  /** Short label and value rows under the body (hours, totals). */
  facts?: [string, string][];
  /** Why they got it. Defaults to the account-email line. */
  footer?: string;
};

/** Which way real emails go out, if any. Resend wins when both are set. */
export function emailProvider(): "resend" | "smtp" | null {
  if (process.env.RESEND_API_KEY) return "resend";
  if (process.env.SMTP_USER && process.env.SMTP_PASS) return "smtp";
  return null;
}

/** True when real emails can go out (Resend, or Gmail and other SMTP). */
export function isEmailConfigured() {
  return emailProvider() !== null;
}

export type SendResult = { ok: true; id?: string; devLink?: string } | { ok: false; reason: string };

export function render({ heading, body, cta, facts, footer }: Email) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<!doctype html><html><body style="margin:0;background:#f5f5f0;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0b0c0a">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
  <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e2e2da;border-radius:14px">
  <tr><td style="padding:32px 32px 8px"><span style="font-size:20px;font-weight:700;letter-spacing:-0.04em">hourpath<span style="color:#9fc41d">.</span></span></td></tr>
  <tr><td style="padding:8px 32px 0"><h1 style="font-size:22px;line-height:1.25;margin:16px 0 8px;letter-spacing:-0.02em">${esc(heading)}</h1>
  <p style="font-size:15px;line-height:1.6;color:#4d4f48;margin:0 0 24px">${esc(body)}</p>
  ${
    facts?.length
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border:1px solid #e2e2da;border-radius:12px;background:#fbfbf8">${facts
          .map(
            ([k, v]) =>
              `<tr><td style="padding:10px 14px;font-size:13px;color:#6d6f66">${esc(k)}</td><td align="right" style="padding:10px 14px;font-size:14px;font-weight:600;color:#0b0c0a">${esc(v)}</td></tr>`,
          )
          .join("")}</table>`
      : ""
  }
  ${cta ? `<a href="${esc(cta.href)}" style="display:inline-block;background:#c3ea3b;color:#0b0c0a;text-decoration:none;font-weight:600;font-size:14px;padding:12px 18px;border-radius:10px">${esc(cta.label)}</a>
  <p style="font-size:12px;line-height:1.6;color:#93958b;margin:20px 0 0;word-break:break-all">Or paste this link into your browser:<br>${esc(cta.href)}</p>` : ""}
  </td></tr>
  <tr><td style="padding:28px 32px 32px;font-size:12px;color:#93958b">${esc(footer ?? "You received this because someone used this address on HourPath. If that wasn't you, you can ignore this email.")}</td></tr>
  </table></td></tr></table></body></html>`;
}

function plainText(email: Email) {
  return `${email.heading}\n\n${email.body}${email.facts?.length ? `\n\n${email.facts.map(([k, v]) => `${k}: ${v}`).join("\n")}` : ""}${email.cta ? `\n\n${email.cta.label}: ${email.cta.href}` : ""}`;
}

type Transport = { sendMail(m: Record<string, unknown>): Promise<{ messageId?: string }> };
let smtp: Transport | null = null;

/**
 * Gmail (or any SMTP server) with an app password. No domain needed:
 * mail goes out from the Gmail address itself, to anyone.
 */
async function smtpTransport(): Promise<Transport> {
  if (smtp) return smtp;
  const nodemailer = await import("nodemailer");
  const port = Number(process.env.SMTP_PORT ?? 465);
  smtp = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "smtp.gmail.com",
    port,
    secure: port === 465,
    // Google shows app passwords in groups of four; the spaces aren't part of it.
    auth: { user: process.env.SMTP_USER!, pass: process.env.SMTP_PASS!.replace(/\s+/g, "") },
  }) as unknown as Transport;
  return smtp;
}

/**
 * Sends through Resend's HTTP API, or through SMTP (Gmail) when that's what is set up.
 * With neither in development the link is logged instead.
 */
export async function sendEmail(email: Email): Promise<SendResult> {
  const provider = emailProvider();
  if (!provider) {
    if (process.env.NODE_ENV !== "production" || process.env.HP_EMAIL_DEV_LOG === "1") {
      console.info(`[email:dev] to=${email.to} subject="${email.subject}" link=${email.cta?.href ?? "-"}`);
      return { ok: true, devLink: email.cta?.href };
    }
    return { ok: false, reason: "Email is not configured yet." };
  }

  if (provider === "smtp") {
    try {
      const t = await smtpTransport();
      const info = await t.sendMail({
        from: process.env.EMAIL_FROM ?? `HourPath <${process.env.SMTP_USER}>`,
        to: email.to,
        subject: email.subject,
        html: render(email),
        text: plainText(email),
      });
      return { ok: true, id: info.messageId };
    } catch (err) {
      console.error(`[email] SMTP error: ${String((err as Error)?.message ?? err).slice(0, 300)}`);
      return { ok: false, reason: "We couldn't send the email. Please try again shortly." };
    }
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM ?? "HourPath <onboarding@resend.dev>",
      to: [email.to],
      subject: email.subject,
      html: render(email),
      text: plainText(email),
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[email] Resend error ${res.status}: ${detail.slice(0, 300)}`);
    return { ok: false, reason: "We couldn't send the email. Please try again shortly." };
  }
  const json = (await res.json().catch(() => ({}))) as { id?: string };
  return { ok: true, id: json.id };
}
