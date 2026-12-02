/** Formatting helpers shared by server and client. */

/** 3725 -> "1:02:05" */
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/** 5400 -> "1h 30m", 300 -> "5m", 0 -> "0m" */
export function duration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return m === 60 ? `${h + 1}h` : `${h}h ${m}m`;
}

/** Decimal hours for tables and exports: 5400 -> "1.50" */
export function hours(seconds: number, digits = 2) {
  return (Math.max(0, seconds) / 3600).toFixed(digits);
}

export function money(cents: number, currency = "USD") {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

export function percent(part: number, whole: number) {
  if (!whole) return 0;
  return Math.round((part / whole) * 100);
}

/** Calendar helpers on plain YYYY-MM-DD strings (no time zone drift). */
export function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function weekStartOf(iso: string, weekStart: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  const diff = (d.getUTCDay() - weekStart + 7) % 7;
  return addDays(iso, -diff);
}

export function monthBounds(iso: string) {
  const [y, m] = iso.split("-").map(Number);
  const first = `${y}-${String(m).padStart(2, "0")}-01`;
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { first, last };
}

/** Today's date (YYYY-MM-DD) in a given IANA zone. */
export function todayIn(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function dayLabel(iso: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

export function timeIn(date: Date | string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(date));
}

export function dateTimeIn(date: Date | string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(date));
}

export function relative(date: Date | string) {
  const diff = (Date.now() - new Date(date).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export const PROJECT_COLORS = ["signal", "sky", "amber", "tide", "coral", "plum", "ink"] as const;
export type ProjectColor = (typeof PROJECT_COLORS)[number];
/** Project identity colors map onto the validated data palette, in its fixed order. */
export const PROJECT_COLOR_VAR: Record<string, string> = {
  signal: "var(--chart-1)",
  sky: "var(--chart-2)",
  amber: "var(--chart-3)",
  tide: "var(--chart-4)",
  coral: "var(--chart-5)",
  plum: "var(--chart-6)",
  ink: "var(--ink-400)",
};

export const PROJECT_COLOR_LABEL: Record<string, string> = {
  signal: "Lime",
  sky: "Blue",
  amber: "Amber",
  tide: "Teal",
  coral: "Coral",
  plum: "Violet",
  ink: "Graphite",
};

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
