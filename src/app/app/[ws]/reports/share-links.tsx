"use client";
import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Copy, Eye, KeyRound, Link2, Plus } from "lucide-react";
import { ActionForm } from "@/components/ui/form";
import { Field, Input, Select, Switch } from "@/components/ui/field";
import { Button, SubmitButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, EmptyState } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { createShareAction, revokeShareAction, shareLinkUrlAction, updateShareAction } from "@/app/app/actions";
import { cn } from "@/lib/cn";
import { relative } from "@/lib/format";

export type ShareLink = {
  id: string;
  title: string;
  tokenHint: string;
  scope: string;
  period: string;
  hasPassword: boolean;
  /** The full link can be copied again (links made before December 3, 2026 can't). */
  canCopy: boolean;
  /** Extras the client can see, e.g. ["screenshots", "activity"]. */
  extras: string[];
  show: { members: boolean; descriptions: boolean; amounts: boolean; screenshots: boolean; activity: boolean; apps: boolean };
  expiresAt: string | null;
  revokedAt: string | null;
  views: number;
  opens: number;
  lastViewedAt: string | null;
  createdBy: string;
};

export function ShareLinks({
  slug,
  links,
  clients,
  projects,
  defaults,
  tracking,
  now,
}: {
  slug: string;
  links: ShareLink[];
  clients: { id: string; name: string }[];
  projects: { id: string; name: string; clientId: string | null }[];
  defaults: { from: string; to: string; clientId?: string };
  /** What this workspace records; new links share it by default. */
  tracking: { screenshots: boolean; activity: boolean; apps: boolean };
  now: number;
}) {
  const [editing, setEditing] = useState<ShareLink | null>(null);
  const sp = useSearchParams();
  const [manualOpen, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [clientId, setClientId] = useState(defaults.clientId ?? "");
  const [pending, start] = useTransition();
  const router = useRouter();
  const { toast } = useToast();
  const [dismissed, setDismissed] = useState(false);
  const [period, setPeriod] = useState<"range" | "all">("range");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyLink = (l: ShareLink) =>
    start(async () => {
      const r = await shareLinkUrlAction(slug, l.id);
      const link = r.ok ? String(r.data?.url ?? "") : "";
      if (!link) {
        toast({ tone: "error", title: r.error ?? "Couldn't copy the link." });
        return;
      }
      try {
        await navigator.clipboard.writeText(link);
        setCopiedId(l.id);
        setTimeout(() => setCopiedId((c) => (c === l.id ? null : c)), 1800);
        toast({ tone: "success", title: "Link copied", body: "Paste it anywhere to share the report." });
      } catch {
        // Clipboard blocked (e.g. an insecure context): show it instead.
        setUrl(link);
        setOpen(true);
      }
    });
  const open = manualOpen || (Boolean(sp.get("share")) && !dismissed);
  const status = (l: ShareLink) =>
    l.revokedAt ? { t: "Revoked", tone: "danger" as const } : l.expiresAt && Date.parse(l.expiresAt) < now ? { t: "Expired", tone: "warning" as const } : { t: "Active", tone: "accent" as const };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4 px-5 pb-3 pt-4">
        <div>
          <h2 className="text-[15px] font-semibold">Client links</h2>
          <p className="mt-0.5 max-w-xl text-[13px] text-muted">Read-only report pages for one client or project. Unguessable, optionally password protected, never indexed by search engines, and revocable at any time.</p>
        </div>
        <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => { setUrl(null); setPeriod("range"); setOpen(true); }}>
          New link
        </Button>
      </div>
      {links.length === 0 ? (
        <EmptyState icon={<Link2 className="h-6 w-6" />} title="No client links yet" body="Share a live report instead of exporting spreadsheets." className="py-8" />
      ) : (
        <ul className="divide-y divide-[var(--line)] border-t border-line">
          {links.map((l) => {
            const s = status(l);
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="flex items-center gap-2 truncate text-sm font-medium">
                    {l.title}
                    {l.hasPassword && <KeyRound className="h-3.5 w-3.5 text-subtle" aria-label="Password protected" />}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {l.scope}, {l.period}. Ends in …{l.tokenHint}, made by {l.createdBy}
                    {l.extras.length > 0 && `. Shows ${l.extras.join(", ")}`}
                  </p>
                </div>
                <span className="flex items-center gap-1.5 text-xs text-muted" title={`${l.views} unique ${l.views === 1 ? "visitor" : "visitors"}, opened ${l.opens} ${l.opens === 1 ? "time" : "times"}`}>
                  <Eye className="h-3.5 w-3.5" aria-hidden /> {l.views} {l.views === 1 ? "visitor" : "visitors"}
                  {l.lastViewedAt && <span className="hidden sm:inline">· last {relative(l.lastViewedAt)}</span>}
                </span>
                <span className="text-xs text-muted">{l.expiresAt ? `Expires ${new Date(l.expiresAt).toLocaleDateString()}` : "No expiry"}</span>
                <Badge tone={s.tone}>{s.t}</Badge>
                {s.t === "Active" && l.canCopy && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={pending}
                    icon={copiedId === l.id ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    onClick={() => copyLink(l)}
                    aria-label={`Copy the link to ${l.title}`}
                  >
                    {copiedId === l.id ? "Copied" : "Copy link"}
                  </Button>
                )}
                {s.t !== "Revoked" && (
                  <Button variant="ghost" size="sm" onClick={() => setEditing(l)} aria-label={`Edit what ${l.title} shows`}>
                    Edit
                  </Button>
                )}
                {s.t === "Active" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const r = await revokeShareAction(slug, l.id);
                        toast(r.ok ? { tone: "success", title: r.message ?? "Revoked" } : { tone: "error", title: r.error ?? "Couldn't revoke." });
                        router.refresh();
                      })
                    }
                  >
                    Revoke
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="px-5 py-3 text-xs text-subtle">Only people who manage client links can copy them, and links are stored encrypted. Links made before December 3, 2026 can&apos;t be copied again: revoke one and make a new one if you need it.</p>

      <Dialog open={open} onClose={() => { setOpen(false); setDismissed(true); }} title={url ? "Link created" : "New client link"} description={url ? "Anyone with this link can view the report. You can copy it again any time from the list." : "Choose exactly what the client can see."} size="lg">
        {url ? (
          <div className="grid gap-4">
            <div className="flex gap-2">
              <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" aria-label="Share link" />
              <Button
                icon={copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                onClick={() => {
                  void navigator.clipboard.writeText(url);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <div className="flex justify-end gap-2">
              <a href={url} target="_blank" rel="noreferrer" className="text-sm text-muted underline underline-offset-4 hover:text-fg">Preview</a>
              <Button onClick={() => setOpen(false)}>Done</Button>
            </div>
          </div>
        ) : (
          <ActionForm
            action={createShareAction.bind(null, slug)}
            onSuccess={(s) => {
              setUrl(String(s.data?.url ?? ""));
              router.refresh();
            }}
          >
            <Field label="Title" name="title" hint="The client sees this at the top of the page.">
              {(p) => <Input {...p} name="title" required maxLength={120} defaultValue="Time report" />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Client" name="clientId">
                {(p) => (
                  <Select {...p} name="clientId" value={clientId} onChange={(e) => setClientId(e.target.value)}>
                    <option value="">Choose a client</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Project" name="projectId" optional hint="Leave empty for all of the client's projects.">
                {(p) => (
                  <Select {...p} name="projectId" defaultValue="">
                    <option value="">All projects</option>
                    {projects.filter((x) => !clientId || x.clientId === clientId).map((x) => (
                      <option key={x.id} value={x.id}>{x.name}</option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <fieldset className="grid gap-3">
              <legend className="mb-1.5 text-[13px] font-medium">Time period</legend>
              <input type="hidden" name="period" value={period} />
              <div className="inline-flex w-fit rounded-[10px] border border-line bg-sunken p-0.5 text-sm" role="radiogroup" aria-label="Time period">
                {(["range", "all"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={period === v}
                    onClick={() => setPeriod(v)}
                    className={cn("rounded-[8px] px-3 py-1.5 transition", period === v ? "bg-raised font-medium text-fg shadow-1" : "text-muted hover:text-fg")}
                  >
                    {v === "range" ? "Dates" : "All time"}
                  </button>
                ))}
              </div>
              {period === "range" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="From" name="dateFrom">
                    {(p) => <Input {...p} type="date" name="dateFrom" defaultValue={defaults.from} required />}
                  </Field>
                  <Field label="To" name="dateTo">
                    {(p) => <Input {...p} type="date" name="dateTo" defaultValue={defaults.to} required />}
                  </Field>
                </div>
              ) : (
                <p className="text-[13px] text-muted">Every day with tracked time, up to today. The report keeps growing as new time is tracked, so one link stays up to date.</p>
              )}
            </fieldset>
            <div className="grid gap-3 rounded-xl border border-line p-4">
              <Switch name="showMembers" defaultChecked label="Show who did the work" hint="Names only. Emails and rates are never shown." />
              <Switch name="showDescriptions" defaultChecked label="Show entry descriptions" />
              <Switch name="showAmounts" label="Show billable amounts" hint="Uses your rates. Off by default." />
              <ShowExtras tracking={tracking} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Password" name="password" optional hint="Share it separately from the link.">
                {(p) => <Input {...p} type="password" name="password" autoComplete="new-password" minLength={6} />}
              </Field>
              <Field label="Expires" name="expires">
                {(p) => (
                  <Select {...p} name="expires" defaultValue="30">
                    <option value="7">In 7 days</option>
                    <option value="30">In 30 days</option>
                    <option value="90">In 90 days</option>
                    <option value="never">Never</option>
                  </Select>
                )}
              </Field>
            </div>
            <SubmitButton pendingLabel="Creating…">Create link</SubmitButton>
          </ActionForm>
        )}
      </Dialog>

      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} title={editing ? `Edit “${editing.title}”` : ""} description="Changes apply the next time the client opens or refreshes the link. The address stays the same." size="lg">
        {editing && (
          <ActionForm
            key={editing.id}
            action={updateShareAction.bind(null, slug, editing.id)}
            onSuccess={() => {
              setEditing(null);
              router.refresh();
            }}
          >
            <div className="grid gap-3 rounded-xl border border-line p-4">
              <Switch name="showMembers" defaultChecked={editing.show.members} label="Show who did the work" hint="Names only. Emails and rates are never shown." />
              <Switch name="showDescriptions" defaultChecked={editing.show.descriptions} label="Show entry descriptions" />
              <Switch name="showAmounts" defaultChecked={editing.show.amounts} label="Show billable amounts" hint="Uses your rates." />
              <ShowExtras tracking={tracking} values={editing.show} />
            </div>
            <Field
              label="Expires"
              name="expires"
              hint={
                editing.expiresAt
                  ? `${Date.parse(editing.expiresAt) < now ? "Expired" : "Expires"} ${new Date(editing.expiresAt).toLocaleDateString()}. Pick a new date to extend it.`
                  : "This link never expires."
              }
            >
              {(p) => (
                <Select {...p} name="expires" defaultValue="keep">
                  <option value="keep">{editing.expiresAt ? "Keep the current date" : "Keep: never"}</option>
                  <option value="7">7 days from now</option>
                  <option value="30">30 days from now</option>
                  <option value="90">90 days from now</option>
                  <option value="365">A year from now</option>
                  <option value="never">Never</option>
                </Select>
              )}
            </Field>
            <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
          </ActionForm>
        )}
      </Dialog>
    </div>
  );
}

/** Screenshots, activity and apps: on by default when this workspace records them. */
function ShowExtras({ tracking, values }: { tracking: { screenshots: boolean; activity: boolean; apps: boolean }; values?: { screenshots: boolean; activity: boolean; apps: boolean } }) {
  const off = (what: string) => ` Your workspace doesn't record ${what} right now; turn it on in Settings.`;
  return (
    <>
      <Switch
        name="showScreenshots"
        defaultChecked={values ? values.screenshots : tracking.screenshots}
        label="Show screenshots"
        hint={`The client sees each 10-minute block's screenshots, so they see what was on screen.${tracking.screenshots ? "" : off("screenshots")}`}
      />
      <Switch
        name="showActivity"
        defaultChecked={values ? values.activity : tracking.activity}
        label="Show activity levels"
        hint={`Activity % for every 10-minute block and each day.${tracking.activity ? "" : off("activity")}`}
      />
      <Switch
        name="showApps"
        defaultChecked={values ? values.apps : tracking.apps}
        label="Show apps used"
        hint={`The main app in each block, and time per app for each day.${tracking.apps ? "" : off("app names")}`}
      />
    </>
  );
}
