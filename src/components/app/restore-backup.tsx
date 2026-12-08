"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArchiveRestore } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/** Upload a .hourpath backup and rebuild it as a new workspace. */
export function RestoreBackup({ compact = false }: { compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const { toast } = useToast();

  async function restore(file: File) {
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("backup", file);
    try {
      const res = await fetch("/api/me/restore", { method: "POST", body: fd });
      const body = (await res.json().catch(() => ({}))) as { slug?: string; name?: string; entries?: number; skipped?: number; error?: string };
      if (!res.ok || !body.slug) {
        setError(body.error ?? "Couldn't restore that backup. Nothing was changed.");
        return;
      }
      toast({
        tone: "success",
        title: `${body.name} is back`,
        body: body.skipped ? `${body.entries} entries restored. ${body.skipped} overlapped time already in HourPath and were skipped.` : `${body.entries} time entries restored.`,
      });
      router.push(`/app/${body.slug}/team`);
    } catch {
      setError("Couldn't reach HourPath. Check your connection and try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className={compact ? "grid gap-2" : "grid gap-3 rounded-2xl border border-line bg-sunken p-4"}>
      {!compact && (
        <div className="flex gap-3">
          <span className="portal-icon grid h-9 w-9 shrink-0 place-items-center rounded-xl">
            <ArchiveRestore className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-medium">Restore a backup</p>
            <p className="text-[13px] text-muted">
              Bring back a workspace from its .hourpath file. You need to have been its owner or admin, with this same email.
            </p>
          </div>
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept=".hourpath,application/octet-stream"
        className="sr-only"
        aria-label="Backup file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void restore(f);
        }}
      />
      <Button variant="secondary" size="sm" className="w-fit" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Restoring…" : "Choose backup file"}
      </Button>
      {error && (
        <p role="alert" className="text-[13px] text-[var(--danger)]">
          {error}
        </p>
      )}
    </div>
  );
}
