import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { ReportEntry, ReportGroupRow } from "./services/reports";
import { duration, hours, money } from "@/lib/format";

/* ------------------------------------------------------------------------- */
/* CSV                                                                        */
/* ------------------------------------------------------------------------- */

/** Quote a CSV cell and neutralise spreadsheet formula injection (=, +, -, @). */
function cell(v: unknown) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function entriesCsv(rows: ReportEntry[], opts: { timezone: string; currency: string; showAmounts: boolean }) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: opts.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const head = ["Date", "Start", "End", "Person", "Client", "Project", "Task", "Description", "Billable", "Hours", ...(opts.showAmounts ? [`Amount (${opts.currency})`] : [])];
  const lines = [head.map(cell).join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.day,
        fmt.format(new Date(r.started_at)).replace(",", ""),
        r.ended_at ? fmt.format(new Date(r.ended_at)).replace(",", "") : "running",
        r.user_name,
        r.client_name ?? "",
        r.project_name ?? "",
        r.task_name ?? "",
        r.description,
        r.billable ? "yes" : "no",
        hours(r.seconds),
        ...(opts.showAmounts ? [(r.amount_cents / 100).toFixed(2)] : []),
      ]
        .map(cell)
        .join(","),
    );
  }
  // BOM so Excel opens UTF-8 correctly.
  return "﻿" + lines.join("\r\n") + "\r\n";
}

/* ------------------------------------------------------------------------- */
/* PDF                                                                        */
/* ------------------------------------------------------------------------- */

const INK = rgb(0.043, 0.047, 0.039);
const MUTED = rgb(0.43, 0.44, 0.4);
const LINE = rgb(0.86, 0.86, 0.83);
const LIME = rgb(0.765, 0.918, 0.231);

/** Standard PDF fonts only cover WinAnsi; replace anything else. */
function safe(s: string) {
  return s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

function fit(text: string, font: PDFFont, size: number, max: number) {
  let t = safe(text);
  if (font.widthOfTextAtSize(t, size) <= max) return t;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}...`, size) > max) t = t.slice(0, -1);
  return `${t}...`;
}

export async function reportPdf(input: {
  title: string;
  workspace: string;
  period: string;
  generatedBy: string;
  currency: string;
  showAmounts: boolean;
  groupLabel: string;
  groups: ReportGroupRow[];
  totals: { seconds: number; billable_seconds: number; amount_cents: number };
  entries: ReportEntry[];
}) {
  const doc = await PDFDocument.create();
  doc.setTitle(safe(input.title));
  doc.setProducer("HourPath");
  doc.setCreator("HourPath");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28;
  const H = 841.89;
  const M = 48;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;

  const newPage = () => {
    page = doc.addPage([W, H]);
    y = H - M;
  };
  const ensure = (h: number) => {
    if (y - h < M + 24) newPage();
  };
  const text = (s: string, x: number, size = 10, f = font, color = INK) => page.drawText(safe(s), { x, y, size, font: f, color });

  // Header: wordmark + node
  page.drawText("hourpath", { x: M, y, size: 16, font: bold, color: INK });
  page.drawCircle({ x: M + bold.widthOfTextAtSize("hourpath", 16) + 5, y: y + 1.5, size: 2.6, color: LIME });
  page.drawText(safe(input.workspace), { x: W - M - font.widthOfTextAtSize(safe(input.workspace), 9), y: y + 3, size: 9, font, color: MUTED });
  y -= 40;
  text(input.title, M, 20, bold);
  y -= 18;
  text(input.period, M, 10, font, MUTED);
  y -= 30;

  // Totals band
  const stats: [string, string][] = [
    ["Total", duration(input.totals.seconds)],
    ["Billable", duration(input.totals.billable_seconds)],
    ["Non-billable", duration(Math.max(0, input.totals.seconds - input.totals.billable_seconds))],
  ];
  if (input.showAmounts) stats.push(["Billable amount", money(input.totals.amount_cents, input.currency)]);
  const colW = (W - 2 * M) / stats.length;
  page.drawRectangle({ x: M, y: y - 34, width: W - 2 * M, height: 50, borderColor: LINE, borderWidth: 1, color: rgb(0.98, 0.98, 0.97) });
  stats.forEach(([label, value], i) => {
    page.drawText(label.toUpperCase(), { x: M + 12 + i * colW, y: y, size: 7, font, color: MUTED });
    page.drawText(safe(value), { x: M + 12 + i * colW, y: y - 20, size: 14, font: bold, color: INK });
  });
  y -= 70;

  // Grouped table
  const amountCol = input.showAmounts;
  const cols = amountCol ? [M, M + 270, M + 350, M + 430] : [M, M + 330, M + 420];
  ensure(40);
  text(input.groupLabel, cols[0], 8, bold, MUTED);
  text("HOURS", cols[1], 8, bold, MUTED);
  text("BILLABLE", cols[2], 8, bold, MUTED);
  if (amountCol) text("AMOUNT", cols[3], 8, bold, MUTED);
  y -= 8;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: LINE });
  y -= 14;
  for (const g of input.groups) {
    ensure(18);
    text(fit(g.label, font, 10, cols[1] - cols[0] - 10), cols[0], 10);
    text(hours(g.seconds), cols[1], 10);
    text(hours(g.billable_seconds), cols[2], 10);
    if (amountCol) text(money(g.amount_cents, input.currency), cols[3], 10);
    y -= 16;
  }
  y -= 18;

  // Entries
  if (input.entries.length) {
    ensure(40);
    text("Time entries", M, 12, bold);
    y -= 18;
    const ec = [M, M + 62, M + 160, M + 280, W - M - 40];
    const head = ["DATE", "PERSON", "PROJECT", "DESCRIPTION", "HOURS"];
    const drawHead = () => {
      head.forEach((h, i) => text(h, ec[i], 7, bold, MUTED));
      y -= 7;
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: LINE });
      y -= 12;
    };
    drawHead();
    for (const e of input.entries) {
      if (y - 14 < M + 24) {
        newPage();
        drawHead();
      }
      text(e.day, ec[0], 8.5);
      text(fit(e.user_name, font, 8.5, ec[2] - ec[1] - 6), ec[1], 8.5);
      text(fit(e.project_name ?? "-", font, 8.5, ec[3] - ec[2] - 6), ec[2], 8.5);
      text(fit(`${e.description || "-"}${e.billable ? "" : " (non-billable)"}`, font, 8.5, ec[4] - ec[3] - 8), ec[3], 8.5, font, e.billable ? INK : MUTED);
      text(hours(e.seconds), ec[4], 8.5);
      y -= 13;
    }
  }

  // Footer on every page
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText(safe(`Generated by ${input.generatedBy} with HourPath`), { x: M, y: 28, size: 7.5, font, color: MUTED });
    const label = `Page ${i + 1} of ${pages.length}`;
    p.drawText(label, { x: W - M - font.widthOfTextAtSize(label, 7.5), y: 28, size: 7.5, font, color: MUTED });
  });
  return doc.save();
}

/** A clean one-column invoice: who from, who to, lines, totals, notes. */
export async function invoicePdf(input: {
  number: string | null;
  status: string;
  from: { name: string; details: string | null };
  to: { name: string; contact: string | null; email: string | null };
  issueDate: string;
  dueDate: string;
  period: string | null;
  currency: string;
  lines: { description: string; quantity: number; unit_cents: number; amount_cents: number; kind: string }[];
  subtotal: number;
  discount: number;
  taxBp: number;
  tax: number;
  total: number;
  notes: string | null;
}) {
  const doc = await PDFDocument.create();
  const title = input.number ? `Invoice ${input.number}` : "Draft invoice";
  doc.setTitle(safe(title));
  doc.setProducer("HourPath");
  doc.setCreator("HourPath");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28;
  const H = 841.89;
  const M = 52;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const text = (s: string, x: number, size = 10, f = font, color = INK) => page.drawText(safe(s), { x, y, size, font: f, color });
  const right = (s: string, xr: number, size = 10, f = font, color = INK) =>
    page.drawText(safe(s), { x: xr - f.widthOfTextAtSize(safe(s), size), y, size, font: f, color });
  const m = (c: number) => money(c, input.currency);
  const wrap = (s: string, f: PDFFont, size: number, max: number) => {
    const out: string[] = [];
    for (const para of safe(s).split(/\r?\n/)) {
      let line = "";
      for (const word of para.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (f.widthOfTextAtSize(next, size) > max && line) {
          out.push(line);
          line = word;
        } else line = next;
      }
      out.push(line);
    }
    return out;
  };

  // Lime band across the top, then the wordmark.
  page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: LIME });
  page.drawText(safe(input.from.name), { x: M, y, size: 15, font: bold, color: INK });
  right(input.status === "draft" ? "DRAFT" : input.status === "void" ? "VOID" : input.status === "paid" ? "PAID" : "INVOICE", W - M, 11, bold, input.status === "void" ? MUTED : INK);
  y -= 16;
  for (const l of wrap(input.from.details ?? "", font, 9, 260)) {
    if (!l) continue;
    text(l, M, 9, font, MUTED);
    y -= 12;
  }
  y -= 26;

  // Bill to, and the dates.
  const top = y;
  text("Bill to", M, 8, bold, MUTED);
  y -= 15;
  text(input.to.name, M, 12, bold);
  y -= 14;
  for (const l of [input.to.contact, input.to.email].filter(Boolean) as string[]) {
    text(l, M, 9.5, font, MUTED);
    y -= 13;
  }
  const leftEnd = y;
  y = top;
  const meta: [string, string][] = [
    ["Invoice", input.number ?? "Draft"],
    ["Issued", input.issueDate],
    ["Due", input.dueDate],
  ];
  if (input.period) meta.push(["Period", input.period]);
  for (const [k, v] of meta) {
    text(k, W - M - 190, 9, font, MUTED);
    right(v, W - M, 9.5, bold);
    y -= 15;
  }
  y = Math.min(leftEnd, y) - 26;

  // Lines.
  const cDesc = M;
  const cQty = W - M - 200;
  const cUnit = W - M - 100;
  const cAmt = W - M;
  const head = () => {
    text("Description", cDesc, 8, bold, MUTED);
    right("Qty", cQty, 8, bold, MUTED);
    right("Rate", cUnit, 8, bold, MUTED);
    right("Amount", cAmt, 8, bold, MUTED);
    y -= 8;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: LINE });
    y -= 16;
  };
  head();
  for (const l of input.lines) {
    const desc = wrap(l.description, font, 10, cQty - cDesc - 60);
    if (y - desc.length * 13 < M + 120) {
      page = doc.addPage([W, H]);
      y = H - M;
      head();
    }
    right(l.kind === "hours" ? `${l.quantity.toFixed(2)} h` : String(l.quantity), cQty, 10);
    right(m(l.unit_cents), cUnit, 10, font, MUTED);
    right(m(l.amount_cents), cAmt, 10, bold);
    for (const [i, d] of desc.entries()) {
      text(d, cDesc, 10, i === 0 ? font : font, i === 0 ? INK : MUTED);
      y -= 13;
    }
    y -= 6;
    page.drawLine({ start: { x: M, y: y + 4 }, end: { x: W - M, y: y + 4 }, thickness: 0.4, color: LINE });
    y -= 6;
  }

  // Totals.
  y -= 8;
  const tl = W - M - 190;
  const rows: [string, string][] = [["Subtotal", m(input.subtotal)]];
  if (input.discount > 0) rows.push(["Discount", `-${m(input.discount)}`]);
  if (input.taxBp > 0) rows.push([`Tax (${(input.taxBp / 100).toFixed(input.taxBp % 100 ? 2 : 0)}%)`, m(input.tax)]);
  for (const [k, v] of rows) {
    text(k, tl, 10, font, MUTED);
    right(v, W - M, 10);
    y -= 16;
  }
  y -= 14;
  page.drawRectangle({ x: tl - 10, y: y - 11, width: W - M - tl + 10, height: 30, color: LIME });
  text("Total due", tl, 11, bold);
  right(m(input.total), W - M - 8, 13, bold);
  y -= 56;

  if (input.notes) {
    text("Notes", M, 8, bold, MUTED);
    y -= 14;
    for (const l of wrap(input.notes, font, 9.5, W - 2 * M)) {
      if (y < M + 30) break;
      text(l, M, 9.5, font, MUTED);
      y -= 13;
    }
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText("Made with HourPath", { x: M, y: 28, size: 7.5, font, color: MUTED });
    const label = `Page ${i + 1} of ${pages.length}`;
    p.drawText(label, { x: W - M - font.widthOfTextAtSize(label, 7.5), y: 28, size: 7.5, font, color: MUTED });
  });
  return doc.save();
}
