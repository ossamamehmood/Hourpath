import { Keyboard, MousePointerClick, Activity, Clock4 } from "lucide-react";

export type SlotDetailsValue = {
  trackedSeconds: number;
  activityPct: number | null;
  keyboard: number | null;
  mouse: number | null;
  apps: { name: string; seconds: number }[];
};

const fmtMin = (s: number) => (s >= 60 ? `${Math.round(s / 60)} min` : `${Math.max(1, Math.round(s))} sec`);
const n = (v: number) => v.toLocaleString("en-US");

/**
 * What happened in one 10-minute block, shown next to its screenshot:
 * activity, key presses, mouse use and the apps that were in front.
 */
export function SlotDetails({ value, showActivity = true, showApps = true }: { value: SlotDetailsValue; showActivity?: boolean; showApps?: boolean }) {
  const pct = value.activityPct;
  const tone = pct === null ? "var(--line-strong)" : pct >= 60 ? "var(--chart-billable)" : pct >= 30 ? "var(--amber-500)" : "var(--chart-nonbillable)";
  const stats: { icon: React.ReactNode; label: string; value: string }[] = [
    { icon: <Clock4 className="h-4 w-4" aria-hidden />, label: "Tracked", value: fmtMin(value.trackedSeconds) },
  ];
  if (showActivity) {
    stats.push(
      { icon: <Activity className="h-4 w-4" aria-hidden />, label: "Activity", value: pct === null ? "No data" : `${pct}%` },
      { icon: <Keyboard className="h-4 w-4" aria-hidden />, label: "Key presses", value: value.keyboard === null ? "No data" : n(value.keyboard) },
      { icon: <MousePointerClick className="h-4 w-4" aria-hidden />, label: "Mouse clicks and moves", value: value.mouse === null ? "No data" : n(value.mouse) },
    );
  }
  const appTotal = value.apps.reduce((t, a) => t + a.seconds, 0);
  return (
    <div className="grid gap-4">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-line bg-sunken px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-[11.5px] text-muted">
              {s.icon}
              {s.label}
            </dt>
            <dd className="mt-1 font-display text-[18px] font-semibold tabular">{s.value}</dd>
          </div>
        ))}
      </dl>
      {showActivity && pct !== null && (
        <div className="h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`Activity ${pct}%`}>
          <div className="h-full rounded-full" style={{ width: `${Math.max(3, pct)}%`, background: tone }} />
        </div>
      )}
      {showApps && value.apps.length > 0 && (
        <div>
          <p className="text-[12.5px] font-medium text-muted">Apps in this block</p>
          <ul className="mt-2 grid gap-1.5">
            {value.apps.slice(0, 6).map((a) => (
              <li key={a.name} className="grid grid-cols-[minmax(0,10rem)_1fr_3.5rem] items-center gap-3 text-[13px]">
                <span className="truncate">{a.name}</span>
                <span className="h-1.5 overflow-hidden rounded-full bg-sunken" aria-hidden>
                  <span className="block h-full rounded-full" style={{ width: `${appTotal ? Math.max(3, (a.seconds / appTotal) * 100) : 0}%`, background: "var(--chart-1)" }} />
                </span>
                <span className="text-right text-[12px] tabular text-muted">{fmtMin(a.seconds)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {showActivity && (
        <p className="text-[11.5px] text-subtle">Counts only. HourPath never records which keys were pressed or what was typed.</p>
      )}
    </div>
  );
}
