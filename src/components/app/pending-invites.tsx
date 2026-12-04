"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MailOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { joinInvitationAction } from "@/app/app/actions";
import { ROLE_HINT, ROLE_LABEL, type Role } from "@/lib/roles";

export type PendingInvite = { id: string; workspace: string; role: Role; clientName: string | null; inviter: string };

/** Invitations sent to this person's email, with a Join button each. */
export function PendingInvites({ invites }: { invites: PendingInvite[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const router = useRouter();
  const { toast } = useToast();
  return (
    <ul className="grid gap-2">
      {invites.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-raised p-4">
          <span className="portal-icon grid h-9 w-9 shrink-0 place-items-center rounded-xl">
            <MailOpen className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1 basis-52">
            <p className="text-sm font-medium">{i.workspace}</p>
            <p className="text-xs text-muted">
              {i.inviter} invited you as {ROLE_LABEL[i.role].toLowerCase()}
              {i.clientName ? ` for ${i.clientName}` : ""}. {ROLE_HINT[i.role]}
            </p>
          </div>
          <Button
            size="sm"
            disabled={busy !== null}
            onClick={() => {
              setBusy(i.id);
              start(async () => {
                const r = await joinInvitationAction(i.id);
                if (r.ok && r.data?.slug) {
                  toast({ tone: "success", title: `You joined ${i.workspace}` });
                  router.push(`/app/${String(r.data.slug)}`);
                } else {
                  toast({ tone: "error", title: r.error ?? "That didn't work." });
                  setBusy(null);
                  router.refresh();
                }
              });
            }}
          >
            {busy === i.id ? "Joining…" : "Join"}
          </Button>
        </li>
      ))}
    </ul>
  );
}
