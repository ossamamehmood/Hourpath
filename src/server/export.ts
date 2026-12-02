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
