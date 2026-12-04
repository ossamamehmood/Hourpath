"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { leaveWorkspaceAction } from "@/app/app/actions";
import { ROLE_HINT, ROLE_LABEL, type Role } from "@/lib/roles";

type Ws = { slug: string; name: string; role: Role };

/** Every workspace this person belongs to, their role in it, and a way out. */
export function WorkspacesList({ workspaces }: { workspaces: Ws[] }) {
  const [leaving, setLeaving] = useState<Ws | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { toast } = useToast();
  if (!workspaces.length) {
    return (
      <p className="text-sm text-muted">
        You&apos;re not in a workspace yet. <Link href="/app/onboarding" className="font-medium text-fg underline underline-offset-2">Start one or join a team</Link>.
      </p>
    );
  }
  return (
    <>
      <ul className="divide-y divide-[var(--line)] rounded-2xl border border-line">
        {workspaces.map((w) => (
          <li key={w.slug} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 basis-48">
              <Link href={`/app/${w.slug}`} className="text-sm font-medium hover:underline">{w.name}</Link>
              <p className="text-xs text-muted">{ROLE_HINT[w.role]}</p>
            </div>
            <Badge tone={w.role === "owner" || w.role === "admin" ? "accent" : "outline"}>{ROLE_LABEL[w.role]}</Badge>
            {w.role !== "owner" && (
              <Button variant="ghost" size="sm" onClick={() => setLeaving(w)}>Leave</Button>
            )}
          </li>
        ))}
      </ul>
      <Dialog
        open={Boolean(leaving)}
        onClose={() => setLeaving(null)}
        title={leaving ? `Leave ${leaving.name}?` : ""}
        description="You'll lose access right away and any running timer there stops. The time you tracked stays with the workspace. An admin can invite you back."
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setLeaving(null)}>Stay</Button>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await leaveWorkspaceAction(leaving!.slug);
                toast(r.ok ? { tone: "success", title: `You left ${leaving!.name}` } : { tone: "error", title: r.error ?? "That didn't work." });
                setLeaving(null);
                router.refresh();
              })
            }
          >
            {pending ? "Leaving…" : "Leave workspace"}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
