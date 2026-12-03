import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, MessageSquareText } from "lucide-react";
import type { clientWeek } from "@/server/services/client-portal";
import { addDays, dayLabel, duration, money, timeIn } from "@/lib/format";
import { cn } from "@/lib/cn";
import { EmptyState, PageHeader, Panel, PanelHeader, ProjectDot } from "@/components/ui/misc";
import { CountUp, Reveal, WeekDecision } from "@/components/portal/portal-ui";

type Week = Awaited<ReturnType<typeof clientWeek>>;

/** The client's read-only week: everyone's hours on their projects, day by day, with sign-off. */
export function ClientTimesheet({ ws, week, today, clientName, currency, timezone }: { ws: string; week: Week; today: string; clientName: string; currency: string; timezone: string }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(week.from, i));
  const next = addDays(week.from, 7);
  const maxDay = Math.max(1, ...week.dayTotals);
  const people = new Set(week.rows.map((r) => r.user_id)).size;
  const timeline = (day: string, member: string) => `/app/${ws}/timeline?date=${day}&member=${member}`;

  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Timesheet"
        title={`Week of ${dayLabel(week.from, { month: "long", day: "numeric" })}`}
        description={`Every hour tracked on ${clientName}'s projects, by person and day. Click a day to see its 10-minute slots and comment on them.`}
        actions={
          <div className="flex items-center rounded-[10px] border border-line-strong bg-raised">
            <Link href={`?week=${addDays(week.from, -7)}`} className="grid h-10 w-10 place-items-center rounded-l-[10px] hover:bg-sunken" aria-label="Previous week">
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <span className="flex h-10 items-center gap-2 border-x border-line px-3 text-sm">
              <CalendarDays className="h-4 w-4 text-subtle" aria-hidden />
              {dayLabel(week.from, { month: "short", day: "numeric" })} to {dayLabel(week.to, { month: "short", day: "numeric" })}
            </span>
            {next <= today ? (
              <Link href={`?week=${next}`} className="grid h-10 w-10 place-items-center rounded-r-[10px] hover:bg-sunken" aria-label="Next week">
                <ChevronRight className="h-4 w-4" />
              </Link>
            ) : (
              <span className="grid h-10 w-10 place-items-center text-subtle opacity-40" aria-hidden>
                <ChevronRight className="h-4 w-4" />
              </span>
            )}
          </div>
        }
      />

      <Reveal as="section" className="portal-hero rounded-[1.4rem] px-6 py-6 sm:px-8">
        <div className="portal-sheen" aria-hidden />
        <div className="flex flex-wrap items-end justify-between gap-6">
          <dl className="flex flex-wrap gap-x-10 gap-y-4">
            <div>
              <dt className="text-[13px] text-white/70">Hours this week</dt>
              <dd className="mt-1 font-display text-[2.6rem] font-semibold leading-none tracking-[-0.04em] text-[#e0fd8c]">
                <CountUp value={week.totalSeconds} kind="duration" />
              </dd>
            </div>
            {week.amounts && (
              <div>
                <dt className="text-[13px] text-white/70">Billed this week</dt>
                <dd className="mt-1 font-display text-[2.6rem] font-semibold leading-none tracking-[-0.04em] text-white">
                  <CountUp value={week.amountCents} kind="money" currency={currency} />
                </dd>
              </div>
            )}
            <div>
              <dt className="text-[13px] text-white/70">People</dt>
              <dd className="mt-1 font-display text-[2.6rem] font-semibold leading-none tracking-[-0.04em] text-white">{people}</dd>
            </div>
          </dl>
          <div className="grid gap-2">
            {week.decision?.status === "changes_requested" && week.decision.note && (
              <p className="max-w-sm rounded-xl bg-white/10 px-3 py-2 text-[13px] text-white/85">Your note: {week.decision.note}</p>
            )}
            <WeekDecision slug={ws} weekStart={week.from} decision={week.decision} hasTime={week.totalSeconds > 0} tone="dark" />
          </div>
        </div>
      </Reveal>

      <Reveal>
        <Panel>
          <PanelHeader title="By person and day" description="Hours are counted on the day each entry starts, in the team's time zone." />
          {week.rows.length === 0 ? (
            <EmptyState icon={<CalendarDays className="h-6 w-6" />} title="No time this week" body="Pick another week with the arrows above." className="pb-10" />
          ) : (
            <div className="overflow-x-auto px-5 pb-5">
              <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th scope="col" className="py-2 pr-3 font-medium">Person and project</th>
                    {days.map((d) => (
                      <th key={d} scope="col" className={cn("px-1 py-2 text-center font-medium", d === today && "text-accent-text")}>
                        {dayLabel(d, { weekday: "short" })}
                        <span className="block font-mono text-[10.5px] text-subtle">{dayLabel(d, { day: "numeric" })}</span>
                      </th>
                    ))}
                    <th scope="col" className="py-2 pl-3 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {week.rows.map((r) => (
                    <tr key={`${r.user_id}:${r.project_id}`} className="group">
                      <th scope="row" className="border-t border-line py-2.5 pr-3 text-left font-normal">
                        <span className="block truncate font-medium">{r.user_name}</span>
                        <span className="flex items-center gap-1.5 truncate text-xs text-muted">
                          <ProjectDot color={r.project_color} />
                          {r.project_name}
                        </span>
                      </th>
                      {r.days.map((sec, i) => (
                        <td key={days[i]} className="border-t border-line px-1 py-2 text-center">
                          {sec > 0 ? (
                            <Link
                              href={timeline(days[i], r.user_id)}
                              className="inline-flex min-w-[3.6rem] justify-center rounded-lg px-2 py-1.5 font-mono text-[12.5px] tabular transition-[background-color,transform] hover:-translate-y-px hover:bg-[var(--signal-400)] hover:text-ink-950"
                              style={{ background: `color-mix(in oklab, var(--signal-500) ${Math.round(12 + (sec / maxDay) * 40)}%, transparent)` }}
                              aria-label={`${r.user_name}, ${dayLabel(days[i])}: ${duration(sec)}. Open the slots.`}
                            >
                              {duration(sec)}
                            </Link>
                          ) : (
                            <span className="text-subtle" aria-label="No time">
                              ·
                            </span>
                          )}
                        </td>
                      ))}
                      <td className="border-t border-line py-2.5 pl-3 text-right">
                        <span className="block font-medium tabular">{duration(r.total)}</span>
                        {week.amounts && <span className="block text-xs text-muted tabular">{money(r.amount_cents, currency)}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="text-sm">
                    <th scope="row" className="border-t-2 border-line-strong py-3 pr-3 text-left font-medium">Each day</th>
                    {week.dayTotals.map((sec, i) => (
                      <td key={days[i]} className="border-t-2 border-line-strong px-1 py-3 text-center font-mono text-[12.5px] tabular text-muted">
                        {sec ? duration(sec) : ""}
                      </td>
                    ))}
                    <td className="border-t-2 border-line-strong py-3 pl-3 text-right font-semibold tabular">{duration(week.totalSeconds)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Panel>
      </Reveal>

      {week.entries.length > 0 && (
        <Reveal>
          <Panel>
            <PanelHeader title="Every entry" description="What was worked on. Open one to review its slots, screenshots and activity, and comment on any of them." />
            <ul className="divide-y divide-[var(--line)] border-t border-line">
              {week.entries.map((e) => (
                <li key={e.id}>
                  <Link href={timeline(e.day, e.user_id)} className="group flex items-center gap-4 px-5 py-3 transition-colors hover:bg-sunken">
                    <span className="w-24 shrink-0 text-xs text-muted">
                      {dayLabel(e.day, { weekday: "short", day: "numeric" })}
                      <span className="block font-mono text-[11px] text-subtle">{timeIn(e.started_at, timezone)}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{e.description || <span className="text-subtle">No description</span>}</span>
                      <span className="flex items-center gap-1.5 truncate text-xs text-muted">
                        <ProjectDot color={e.project_color} />
                        {e.project_name}, {e.user_name}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      {e.ended_at ? <span className="tabular text-sm text-muted">{duration(e.seconds)}</span> : <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-fg">Live</span>}
                      <MessageSquareText className="h-4 w-4 text-subtle opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </Reveal>
      )}
    </div>
  );
}
