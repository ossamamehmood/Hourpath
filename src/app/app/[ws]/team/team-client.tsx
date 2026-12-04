"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, MailPlus, MoreHorizontal, UserMinus, UserPlus, Check } from "lucide-react";
import { ActionForm } from "@/components/ui/form";
import { Field, Input, Select } from "@/components/ui/field";
import { Button, SubmitButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Menu, MenuItem } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { Avatar, Badge } from "@/components/ui/misc";
import { inviteAction, resendInviteAction, revokeInviteAction, setMemberStatusAction, transferOwnershipAction, updateMemberAction } from "@/app/app/actions";
import { ROLE_HINT, ROLE_LABEL, type Role } from "@/lib/roles";
import { money, relative } from "@/lib/format";

type Member = { membershipId: string; userId: string; name: string; avatarVersion: number | null; email: string; role: Role; status: "active" | "deactivated"; rateCents: number | null; clientId: string | null; clientName: string | null; joinedAt: string };
type Invite = { id: string; email: string; role: Role; expiresAt: string; clientName: string | null };

export function InviteButton({ slug, roles, clients }: { slug: string; roles: Role[]; clients: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<Role>("member");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const router = useRouter();
  return (
    <>
      <Button size="sm" icon={<UserPlus className="h-4 w-4" />} onClick={() => { setOpen(true); setLink(null); }}>
        Invite people
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Invite someone" description="They'll get an email with a link that works for 7 days.">
        {link ? (
          <div className="grid gap-4">
            <p className="text-sm text-muted">Invitation ready. If the email doesn&apos;t arrive, send them this link directly:</p>
            <div className="flex gap-2">
              <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Invitation link" className="font-mono text-xs" />
              <Button
                variant="secondary"
                icon={copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                onClick={() => {
                  void navigator.clipboard.writeText(link);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setLink(null)}>Invite another</Button>
              <Button onClick={() => setOpen(false)}>Done</Button>
            </div>
          </div>
        ) : (
          <ActionForm
            action={inviteAction.bind(null, slug)}
            onSuccess={(s) => {
              setLink(String(s.data?.link ?? ""));
              router.refresh();
            }}
          >
            <Field label="Email" name="email">
              {(p) => <Input {...p} type="email" name="email" required autoFocus placeholder="name@company.com" />}
            </Field>
            <Field label="Role" name="role" hint={ROLE_HINT[role]}>
              {(p) => (
                <Select {...p} name="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                  {roles.map((r) => (
                    <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                  ))}
                </Select>
              )}
            </Field>
            {role === "client_viewer" && (
              <Field label="Which client can they see?" name="clientId">
                {(p) => (
                  <Select {...p} name="clientId" required defaultValue="">
                    <option value="" disabled>Choose a client</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
            <SubmitButton icon={<MailPlus className="h-4 w-4" />} pendingLabel="Sending…">Send invitation</SubmitButton>
          </ActionForm>
        )}
      </Dialog>
    </>
  );
}

export function MembersTable({
  slug,
  members,
  invites,
  canManage,
  showRates,
  currency,
  roles,
  clients,
  currentUserId,
  isOwner = false,
}: {
  slug: string;
  members: Member[];
  invites: Invite[];
  canManage: boolean;
  showRates: boolean;
  currency: string;
  roles: Role[];
  clients: { id: string; name: string }[];
  currentUserId: string;
  isOwner?: boolean;
}) {
  const [editing, setEditing] = useState<Member | null>(null);
  const [handing, setHanding] = useState<Member | null>(null);
  const [editRole, setEditRole] = useState<Role>("member");
  const [pending, start] = useTransition();
  const router = useRouter();
  const { toast } = useToast();
  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const r = await fn();
      toast(r.ok ? { tone: "success", title: r.message ?? "Done" } : { tone: "error", title: r.error ?? "That didn't work." });
      router.refresh();
    });

  return (
    <>
      <ul className="divide-y divide-[var(--line)]">
        {members.map((m) => (
          <li key={m.membershipId} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 ${m.status === "deactivated" ? "opacity-60" : ""}`}>
            <Avatar name={m.name} size={34} userId={m.userId} version={m.avatarVersion} />
            <div className="min-w-0 flex-1 basis-48">
              <p className="truncate text-sm font-medium">
                {m.name} {m.userId === currentUserId && <span className="font-normal text-subtle">(you)</span>}
              </p>
              <p className="truncate text-xs text-muted">{m.email || "Email hidden"}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={m.role === "owner" || m.role === "admin" ? "accent" : m.role === "client_viewer" ? "secondary" : "outline"}>{ROLE_LABEL[m.role]}</Badge>
              {m.clientName && <Badge>{m.clientName}</Badge>}
              {m.status === "deactivated" && <Badge tone="warning">No access</Badge>}
            </div>
            {showRates && <span className="w-24 text-right text-sm tabular text-muted">{m.rateCents != null ? `${money(m.rateCents, currency)}/h` : "—"}</span>}
            <span className="hidden w-24 text-right text-xs text-subtle md:block">Joined {relative(m.joinedAt)}</span>
            <div className="w-9">
              {canManage && m.role !== "owner" && m.userId !== currentUserId && (
                <Menu
                  label="Member actions"
                  trigger={(p) => (
                    <button {...p} className="grid h-8 w-8 place-items-center rounded-md text-subtle hover:bg-sunken hover:text-fg" aria-label={`Actions for ${m.name}`}>
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  )}
                >
                  {(close) => (
                    <>
                      <MenuItem onClick={() => { close(); setEditRole(m.role); setEditing(m); }}>Change role{showRates ? " or rate" : ""}</MenuItem>
                      {isOwner && m.status === "active" && m.role !== "client_viewer" && (
                        <MenuItem onClick={() => { close(); setHanding(m); }}>Make owner</MenuItem>
                      )}
                      {m.status === "active" ? (
                        <MenuItem danger onClick={() => { close(); run(() => setMemberStatusAction(slug, m.membershipId, "deactivated")); }}>
                          <UserMinus className="h-4 w-4" /> Remove access
                        </MenuItem>
                      ) : (
                        <MenuItem onClick={() => { close(); run(() => setMemberStatusAction(slug, m.membershipId, "active")); }}>Restore access</MenuItem>
                      )}
                    </>
                  )}
                </Menu>
              )}
            </div>
          </li>
        ))}
        {invites.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-[color-mix(in_oklab,var(--bg-raised)_94%,var(--fg))] px-5 py-3">
            <span className="grid h-[34px] w-[34px] place-items-center rounded-full border border-dashed border-line-strong text-subtle">
              <MailPlus className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1 basis-48">
              <p className="truncate text-sm font-medium">{i.email}</p>
              <p className="text-xs text-muted">Invited as {ROLE_LABEL[i.role].toLowerCase()}{i.clientName ? ` for ${i.clientName}` : ""}, expires {new Date(i.expiresAt).toLocaleDateString()}</p>
            </div>
            <Badge tone="warning">Pending</Badge>
            {canManage && (
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => resendInviteAction(slug, i.id))}>
                  Resend
                </Button>
                <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => revokeInviteAction(slug, i.id))}>
                  Withdraw
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      <Dialog
        open={Boolean(handing)}
        onClose={() => setHanding(null)}
        title={handing ? `Make ${handing.name} the owner?` : ""}
        description="They get full control, including settings and deleting the workspace. You stay on as an admin. Only they can hand it back."
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setHanding(null)}>Cancel</Button>
          <Button
            disabled={pending}
            onClick={() => {
              const m = handing!;
              setHanding(null);
              run(() => transferOwnershipAction(slug, m.membershipId));
            }}
          >
            Make owner
          </Button>
        </div>
      </Dialog>

      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} title={editing ? `Edit ${editing.name}` : ""}>
        {editing && (
          <ActionForm action={updateMemberAction.bind(null, slug)} onSuccess={() => { setEditing(null); router.refresh(); }}>
            <input type="hidden" name="id" value={editing.membershipId} />
            <Field label="Role" name="role" hint={ROLE_HINT[editRole]}>
              {(p) => (
                <Select {...p} name="role" value={editRole} onChange={(e) => setEditRole(e.target.value as Role)}>
                  {roles.map((r) => (
                    <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                  ))}
                </Select>
              )}
            </Field>
            {editRole === "client_viewer" && (
              <Field label="Client" name="clientId">
                {(p) => (
                  <Select {...p} name="clientId" defaultValue={editing.clientId ?? ""} required>
                    <option value="" disabled>Choose a client</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
            {showRates && (
              <Field label={`Personal hourly rate (${currency})`} name="rate" optional hint="Used when a project has no rate of its own.">
                {(p) => <Input {...p} name="rate" inputMode="decimal" defaultValue={editing.rateCents != null ? String(editing.rateCents / 100) : ""} />}
              </Field>
            )}
            <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
          </ActionForm>
        )}
      </Dialog>
    </>
  );
}
