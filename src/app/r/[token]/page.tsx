import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { KeyRound, Link2Off } from "lucide-react";
import { withSystem } from "@/server/db/context";
import { openPublicReport } from "@/server/services/share";
import { requestMeta } from "@/server/request";
import { hmac } from "@/server/crypto";
import { dayLabel, duration, hours, money, percent } from "@/lib/format";
import { Logo } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button-styles";
import { unlockReport } from "./actions";
import { PrintButton } from "./print-button";

export const metadata: Metadata = {
  title: "Shared time report",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6 print:py-2">
        <Logo className="text-[14px]" />
        <span className="eyebrow">Read-only report</span>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-6 pb-20">{children}</main>
    </div>
  );
}

function Message({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <Shell>
      <div className="mx-auto max-w-md py-24 text-center">
        <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl border border-line bg-sunken text-muted">{icon}</div>
        <h1 className="font-display text-3xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted">{body}</p>
      </div>
    </Shell>
  );
}

export default async function SharedReportPage({ params, searchParams }: PageProps<"/r/[token]">) {
  const { token } = await params;
  const { e, view: viewParam } = await searchParams;
  const view = viewParam === "day" || viewParam === "month" ? viewParam : "week";
  const jar = await cookies();
  const unlocked = jar.get(`hp_r_${hmac(token).slice(0, 16)}`)?.value === hmac(`unlock:${token}`);
  const meta = await requestMeta();
  const state = await withSystem((tx) => openPublicReport(tx, token, { unlocked, ipHash: meta.ipHash, userAgent: meta.userAgent }));

  if (state.status === "not_found") return <Message icon={<Link2Off className="h-6 w-6" />} title="Report not found" body="This link isn't valid. Check you copied all of it, or ask the sender for a new one." />;
  if (state.status === "revoked") return <Message icon={<Link2Off className="h-6 w-6" />} title="This link was turned off" body="The sender revoked access to this report. Ask them for a new link if you still need it." />;
  if (state.status === "expired") return <Message icon={<Link2Off className="h-6 w-6" />} title="This link has expired" body="Shared reports can have an expiry date. Ask the sender for a fresh link." />;
  if (state.status === "password") {
    return (
      <Shell>
        <div className="mx-auto max-w-sm py-20">
          <div className="mb-5 grid h-12 w-12 place-items-center rounded-xl border border-line bg-sunken text-muted">
            <KeyRound className="h-5 w-5" />
          </div>
          <h1 className="font-display text-3xl font-semibold">{state.title}</h1>
          <p className="mt-2 text-sm text-muted">From {state.workspaceName}. Enter the password they gave you.</p>
          <form action={unlockReport.bind(null, token)} className="mt-6 grid gap-3">
            <label htmlFor="pw" className="text-[13px] font-medium">Password</label>
            <input id="pw" name="password" type="password" required autoFocus autoComplete="off" className="h-10 rounded-[10px] border border-line-strong bg-raised px-3 text-sm outline-none focus:border-focus" />
            {e === "pw" && <p role="alert" className="text-xs font-medium text-danger">That password isn&apos;t right.</p>}
            {e === "limit" && <p role="alert" className="text-xs font-medium text-danger">Too many attempts. Try again in 15 minutes.</p>}
            <button className={buttonClass("primary", "md")}>View report</button>
          </form>
        </div>
      </Shell>
    );
  }

  if (state.status !== "ok") return null;
  const r = state.report;
  const periods =
    view === "day"
      ? r.byDay.map((x) => ({ key: x.day, label: dayLabel(x.day, { weekday: "short", month: "short", day: "numeric" }), seconds: x.seconds, billable: x.billable_seconds, activity: r.activityByDay[x.day] }))
      : view === "month"
        ? r.byMonth.map((x) => ({ key: x.month, label: dayLabel(`${x.month}-01`, { month: "long", year: "numeric" }), seconds: x.seconds, billable: x.billable_seconds, activity: undefined }))
        : r.byWeek.map((x) => ({ key: x.week, label: `Week of ${dayLabel(x.week, { month: "short", day: "numeric" })}`, seconds: x.seconds, billable: x.billable_seconds, activity: undefined }));
  const maxPeriod = Math.max(...periods.map((w) => w.seconds), 1);
  const shotsByDay = new Map<string, typeof r.screenshots>();
  for (const sh of r.screenshots) shotsByDay.set(sh.day, [...(shotsByDay.get(sh.day) ?? []), sh]);
  const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: r.timeZone });
  return (
    <Shell>
      <section className="border-b border-line pb-8 pt-6">
        <p className="eyebrow">{r.workspaceName} · {r.clientName ?? r.projectName}</p>
        <h1 className="mt-3 font-display text-[40px] font-semibold leading-[1.05] md:text-[52px]">{r.title}</h1>
        <p className="mt-3 text-sm text-muted">
          {dayLabel(r.dateFrom, { month: "long", day: "numeric", year: "numeric" })} to {dayLabel(r.dateTo, { month: "long", day: "numeric", year: "numeric" })}
          {r.projectName && r.clientName ? ` · ${r.projectName}` : ""}
        </p>
        {r.projectDescription && <p className="mt-3 max-w-2xl text-sm">{r.projectDescription}</p>}
        <div className="mt-5 print:hidden"><PrintButton /></div>
      </section>

      <section className={`mt-8 grid gap-px overflow-hidden rounded-2xl border border-line bg-[var(--line)] sm:grid-cols-2 ${r.showActivity ? "lg:grid-cols-5" : "lg:grid-cols-4"}`} aria-label="Totals">
        {[
          ["Total time", duration(r.totals.seconds)],
          ["Billable", duration(r.totals.billable_seconds)],
          ["Non-billable", duration(r.totals.seconds - r.totals.billable_seconds)],
          r.showAmounts ? ["Billable amount", money(r.totals.amount_cents, r.currency)] : ["Billable share", `${percent(r.totals.billable_seconds, r.totals.seconds)}%`],
          ...(r.showActivity ? [["Average activity", r.activityPct === null ? "No data" : `${r.activityPct}%`]] : []),
        ].map(([l, v]) => (
          <div key={l} className="bg-raised p-5">
            <p className="eyebrow">{l}</p>
            <p className="mt-2 font-display tabular text-[30px] font-semibold leading-none">{v}</p>
          </div>
        ))}
      </section>

      {r.totals.seconds === 0 ? (
        <p className="py-16 text-center text-sm text-muted">No completed time was recorded in this period.</p>
      ) : (
        <div className="mt-10 grid gap-10 lg:grid-cols-[1.2fr_1fr]">
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold">By {view}</h2>
              <nav aria-label="Group by" className="flex rounded-[10px] border border-line bg-sunken p-0.5 text-xs print:hidden">
                {(["day", "week", "month"] as const).map((v) => (
                  <Link
                    key={v}
                    href={`?view=${v}`}
                    scroll={false}
                    aria-current={view === v ? "page" : undefined}
                    className={`rounded-md px-3 py-1.5 font-medium capitalize ${view === v ? "bg-raised text-fg shadow-1" : "text-muted hover:text-fg"}`}
                  >
                    {v}
                  </Link>
                ))}
              </nav>
            </div>
            <ul className="mt-4 grid gap-3">
              {periods.map((w) => (
                <li key={w.key} className={`grid items-center gap-3 text-sm ${w.activity !== undefined || (view === "day" && r.showActivity) ? "grid-cols-[minmax(0,130px)_1fr_56px_48px]" : "grid-cols-[minmax(0,130px)_1fr_56px]"}`}>
                  <span className="truncate text-muted">{w.label}</span>
                  <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${hours(w.seconds)} hours, ${hours(w.billable)} billable`}>
                    <div style={{ width: `${(w.billable / maxPeriod) * 100}%`, background: "var(--chart-billable)" }} />
                    <div style={{ width: `${((w.seconds - w.billable) / maxPeriod) * 100}%`, background: "var(--chart-nonbillable)" }} />
                  </div>
                  <span className="text-right tabular">{hours(w.seconds)}h</span>
                  {view === "day" && r.showActivity && <span className="text-right text-xs tabular text-muted" title="Average activity">{w.activity === undefined ? "" : `${w.activity}%`}</span>}
                </li>
              ))}
            </ul>
            <p className="mt-3 flex flex-wrap gap-4 text-xs text-muted">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: "var(--chart-billable)" }} /> Billable</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: "var(--chart-nonbillable)" }} /> Non-billable</span>
              {view === "day" && r.showActivity && <span>Right column: average activity</span>}
            </p>
          </section>
          <section>
            <h2 className="text-[15px] font-semibold">By project</h2>
            <ul className="mt-4 divide-y divide-[var(--line)] border-y border-line">
              {r.byProject.map((p) => (
                <li key={p.name} className="py-3">
                  <div className="flex justify-between gap-4 text-sm">
                    <span className="font-medium">{p.name}</span>
                    <span className="tabular">{hours(p.seconds)}h</span>
                  </div>
                  {p.description && <p className="mt-1 text-xs text-muted">{p.description}</p>}
                </li>
              ))}
            </ul>
            {r.showMembers && r.byMember.length > 0 && (
              <>
                <h2 className="mt-8 text-[15px] font-semibold">By person</h2>
                <ul className="mt-4 divide-y divide-[var(--line)] border-y border-line">
                  {r.byMember.map((m) => (
                    <li key={m.name} className="flex justify-between py-2.5 text-sm">
                      <span>{m.name}</span>
                      <span className="tabular">{hours(m.seconds)}h</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      )}

      {r.showApps && r.apps.length > 0 && (
        <section className="mt-12">
          <h2 className="text-[15px] font-semibold">Apps used</h2>
          <p className="mt-1 text-xs text-muted">Share of tracked time each app was in front, recorded by the HourPath desktop app.</p>
          <ul className="mt-4 grid gap-2.5">
            {r.apps.map((a) => (
              <li key={a.name} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[minmax(0,12rem)_1fr_7rem]">
                <span className="truncate">{a.name}</span>
                <span className="h-2 overflow-hidden rounded-full bg-sunken" aria-hidden>
                  <span className="block h-full rounded-full" style={{ width: `${Math.max(2, a.pct)}%`, background: "var(--chart-1)" }} />
                </span>
                <span className="whitespace-nowrap text-right text-xs tabular text-muted">{a.pct}% · {duration(a.seconds)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.showScreenshots && (
        <section className="mt-12 print:hidden">
          <h2 className="text-[15px] font-semibold">Screenshots</h2>
          <p className="mt-1 text-xs text-muted">
            {r.screenshots.length ? `Taken while this work was tracked. Newest first${r.screenshots.length === 300 ? ", up to 300" : ""}. Click one to open it full size.` : "No screenshots were taken for this work."}
          </p>
          {[...shotsByDay.entries()].map(([day, list]) => (
            <div key={day} className="mt-6">
              <h3 className="text-xs font-medium text-muted">{dayLabel(day, { weekday: "long", month: "long", day: "numeric" })}</h3>
              <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {list.map((sh) => (
                  <li key={sh.id} className="overflow-hidden rounded-xl border border-line bg-raised">
                    <a href={`/r/${token}/shots/${sh.id}`} target="_blank" rel="noopener noreferrer" className="block">
                      {/* eslint-disable-next-line @next/next/no-img-element -- private, link-checked image */}
                      <img src={`/r/${token}/shots/${sh.id}?size=thumb`} alt={`Screenshot at ${timeFmt.format(new Date(sh.capturedAt))}`} loading="lazy" className="aspect-[16/10] w-full object-cover object-top" />
                    </a>
                    <p className="truncate px-2.5 py-2 text-[11.5px] text-muted">
                      {timeFmt.format(new Date(sh.capturedAt))}
                      {sh.member ? ` · ${sh.member}` : ""}
                      {sh.project ? ` · ${sh.project}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {r.entries.length > 0 && (
        <section className="mt-12">
          <h2 className="text-[15px] font-semibold">Daily log</h2>
          <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-raised">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-[0.06em] text-subtle">
                  <th className="px-5 py-2.5 font-medium">Date</th>
                  {r.showMembers && <th className="px-5 py-2.5 font-medium">Person</th>}
                  <th className="px-5 py-2.5 font-medium">Project</th>
                  {r.showDescriptions && <th className="px-5 py-2.5 font-medium">Work</th>}
                  <th className="px-5 py-2.5 text-right font-medium">Hours</th>
                </tr>
              </thead>
              <tbody>
                {r.entries.map((x, i) => (
                  <tr key={i} className="border-b border-line last:border-b-0">
                    <td className="whitespace-nowrap px-5 py-2.5 text-muted">{dayLabel(x.day, { month: "short", day: "numeric" })}</td>
                    {r.showMembers && <td className="px-5 py-2.5">{x.member}</td>}
                    <td className="px-5 py-2.5">{x.project ?? "No project"}</td>
                    {r.showDescriptions && <td className="px-5 py-2.5 text-muted">{x.description ?? ""}{!x.billable && <span className="ml-2 text-xs text-subtle">(non-billable)</span>}</td>}
                    <td className="px-5 py-2.5 text-right tabular">{hours(x.seconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <footer className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-xs text-subtle">
        <span>Times are in {r.workspaceName}&apos;s time zone. This page updates live as time is recorded.</span>
        <Link href="/" className="hover:text-fg">Made with HourPath</Link>
      </footer>
    </Shell>
  );
}
