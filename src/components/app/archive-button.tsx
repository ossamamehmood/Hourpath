"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { ActionState } from "@/lib/action-state";

export function ArchiveButton({ archived, action, redirectTo }: { archived: boolean; action: (archive: boolean) => Promise<ActionState>; redirectTo?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const { toast } = useToast();
  return (
    <Button
      variant="ghost"
      size="sm"
      loading={pending}
      icon={archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
      onClick={() =>
        start(async () => {
          const r = await action(!archived);
          toast(r.ok ? { tone: "success", title: r.message ?? "Done" } : { tone: "error", title: r.error ?? "That didn't work." });
          if (r.ok && redirectTo && !archived) router.push(redirectTo);
          else router.refresh();
        })
      }
    >
      {archived ? "Restore" : "Archive"}
    </Button>
  );
}
