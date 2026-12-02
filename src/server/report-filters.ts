import "server-only";
import type { GroupBy, ReportFilters } from "./services/reports";
import { addDays, todayIn, weekStartOf, monthBounds } from "@/lib/format";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const RANGE_PRESETS = ["this_week", "last_week", "this_month", "last_month", "last_30", "this_year", "custom"] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function get(p: Params, k: string) {
  if (p instanceof URLSearchParams) return p.get(k) ?? undefined;
  const v = p[k];
  return Array.isArray(v) ? v[0] : v;
}
function getAll(p: Params, k: string) {
  if (p instanceof URLSearchParams) return p.getAll(k);
  const v = p[k];
  return (Array.isArray(v) ? v : v ? [v] : []).flatMap((x) => x.split(","));
}

export function resolveRange(preset: RangePreset, tz: string, weekStart: number, from?: string, to?: string) {
  const today = todayIn(tz);
  switch (preset) {
    case "this_week": {
      const s = weekStartOf(today, weekStart);
      return { from: s, to: addDays(s, 6) };
    }
    case "last_week": {
      const s = addDays(weekStartOf(today, weekStart), -7);
      return { from: s, to: addDays(s, 6) };
    }
    case "this_month": {
      const b = monthBounds(today);
      return { from: b.first, to: b.last };
    }
    case "last_month": {
      const b = monthBounds(addDays(monthBounds(today).first, -1));
      return { from: b.first, to: b.last };
    }
    case "last_30":
      return { from: addDays(today, -29), to: today };
    case "this_year":
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    case "custom":
    default: {
      const f = from && DATE.test(from) ? from : addDays(today, -29);
      const t = to && DATE.test(to) ? to : today;
      return f <= t ? { from: f, to: t } : { from: t, to: f };
    }
  }
}

export function parseReportParams(p: Params, tz: string, weekStart: number) {
  const presetRaw = get(p, "range") as RangePreset | undefined;
  const preset: RangePreset = presetRaw && RANGE_PRESETS.includes(presetRaw) ? presetRaw : "this_month";
  const range = resolveRange(preset, tz, weekStart, get(p, "from"), get(p, "to"));
  const groupRaw = get(p, "group") as GroupBy | undefined;
  const group: GroupBy = groupRaw && ["project", "client", "member", "day", "week", "task"].includes(groupRaw) ? groupRaw : "project";
  const billableRaw = get(p, "billable");
  const filters: ReportFilters = {
    ...range,
    clientIds: getAll(p, "client").filter((x) => UUID.test(x)).slice(0, 50),
    projectIds: getAll(p, "project").filter((x) => UUID.test(x)).slice(0, 50),
    userIds: getAll(p, "member").filter((x) => UUID.test(x)).slice(0, 100),
    billable: billableRaw === "billable" || billableRaw === "nonbillable" ? billableRaw : "all",
  };
  return { preset, group, filters };
}
