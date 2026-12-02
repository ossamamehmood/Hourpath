"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { deleteScreenshotAction } from "@/app/app/actions";

type Shot = { id: string; capturedAt: string; label: string; width: number; height: number };

export function CaptureGrid({ slug, shots, canDelete }: { slug: string; shots: Shot[]; canDelete: boolean }) {
  const [open, setOpen] = useState<Shot | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { toast } = useToast();
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {shots.map((s) => (
          <li key={s.id}>
            <button onClick={() => setOpen(s)} className="group block w-full overflow-hidden rounded-xl border border-line bg-raised text-left shadow-1 transition hover:shadow-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- private, auth-gated image route */}
              <img src={`/api/w/${slug}/captures/${s.id}`} alt={`Capture at ${new Date(s.capturedAt).toLocaleString()}`} loading="lazy" className="aspect-video w-full bg-sunken object-cover" />
              <div className="px-3 py-2">
                <p className="text-xs font-medium">{new Date(s.capturedAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
                <p className="truncate text-xs text-muted">{s.label}</p>
              </div>
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={Boolean(open)} onClose={() => setOpen(null)} title={open ? new Date(open.capturedAt).toLocaleString() : ""} description={open?.label} size="lg">
        {open && (
          <div className="grid gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/w/${slug}/captures/${open.id}`} alt="Screen capture" className="w-full rounded-lg border border-line" />
            {canDelete && (
              <div className="flex justify-end">
                <Button
                  variant="danger"
                  size="sm"
                  loading={pending}
                  icon={<Trash2 className="h-4 w-4" />}
                  onClick={() =>
                    start(async () => {
                      const r = await deleteScreenshotAction(slug, open.id);
                      toast(r.ok ? { tone: "success", title: "Capture deleted" } : { tone: "error", title: r.error ?? "Couldn't delete." });
                      setOpen(null);
                      router.refresh();
                    })
                  }
                >
                  Delete permanently
                </Button>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}
