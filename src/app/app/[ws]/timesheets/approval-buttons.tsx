"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, RotateCcw, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { reviewTimesheetAction, submitTimesheetAction } from "@/app/app/actions";

function useRun() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const { toast } = useToast();
  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const r = await fn();
      toast(r.ok ? { tone: "success", title: r.message ?? "Done" } : { tone: "error", title: r.error ?? "That didn't work." });
      router.refresh();
    });
  return { pending, run };
}

export function SubmitWeekButton({ slug, weekStart, disabled }: { slug: string; weekStart: string; disabled?: boolean }) {
  const { pending, run } = useRun();
  return (
    <Button size="sm" icon={<Send className="h-3.5 w-3.5" />} loading={pending} disabled={disabled} onClick={() => run(() => submitTimesheetAction(slug, weekStart))}>
      Submit week
    </Button>
  );
}

export function ReviewButtons({ slug, userId, weekStart, status, name }: { slug: string; userId: string; weekStart: string; status: string | null; name: string }) {
  const { pending, run } = useRun();
  const [reject, setReject] = useState(false);
  const [note, setNote] = useState("");
  if (status === "approved" || status === "rejected") {
    return (
      <Button variant="ghost" size="sm" loading={pending} icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => run(() => reviewTimesheetAction(slug, userId, weekStart, "reopen"))}>
        Reopen
      </Button>
    );
  }
  return (
    <div className="flex gap-1.5">
      <Button variant="secondary" size="sm" icon={<X className="h-3.5 w-3.5" />} disabled={pending} onClick={() => setReject(true)} aria-label={`Send back ${name}'s timesheet`}>
        Send back
      </Button>
      <Button size="sm" icon={<Check className="h-3.5 w-3.5" />} loading={pending} onClick={() => run(() => reviewTimesheetAction(slug, userId, weekStart, "approved"))} aria-label={`Approve ${name}'s timesheet`}>
        Approve
      </Button>
      <Dialog
        open={reject}
        onClose={() => setReject(false)}
        title={`Send ${name}'s week back`}
        description="They'll be notified and can fix entries before resubmitting."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setReject(false)}>Cancel</Button>
            <Button
              loading={pending}
              onClick={() => {
                setReject(false);
                run(() => reviewTimesheetAction(slug, userId, weekStart, "rejected", note));
              }}
            >
              Send back
            </Button>
          </>
        }
      >
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="What needs changing? (optional)" maxLength={500} aria-label="Note" />
      </Dialog>
    </div>
  );
}
