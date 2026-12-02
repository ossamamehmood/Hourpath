"use client";
import { useState, useTransition } from "react";
import { Download, Laptop } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { initialActionState } from "@/lib/action-state";
import { DESKTOP_DIRECT_PATH } from "@/lib/desktop";
import { Panel, PanelHeader } from "@/components/ui/misc";
import { revokeDeviceAction } from "@/app/app/actions";

export type DeviceItem = { id: string; name: string; platform: string; appVersion: string | null; lastSeen: string; created: string };

const PLATFORM = { windows: "Windows", macos: "macOS", linux: "Linux" } as Record<string, string>;

export function DevicesPanel({ devices }: { devices: DeviceItem[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const { toast } = useToast();
  // The row disappears once revoked, so the result is reported from here.
  const signOut = (d: DeviceItem) =>
    start(async () => {
      setBusy(d.id);
      const fd = new FormData();
      fd.set("id", d.id);
      const res = await revokeDeviceAction(initialActionState, fd);
      setBusy(null);
      toast(res.ok ? { tone: "success", title: res.message ?? "Signed out." } : { tone: "error", title: res.error ?? "Couldn't sign that app out." });
    });
  return (
    <Panel>
      <PanelHeader
        title="Desktop apps"
        description="Computers where the HourPath app is signed in to your account. Signing one out stops it tracking straight away."
      />
      <div className="px-5 pb-5">
        {devices.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">No desktop apps signed in yet.</p>
            <a
              href={DESKTOP_DIRECT_PATH}
              download
              className="inline-flex h-9 items-center gap-2 rounded-full border border-line-strong px-4 text-[13px] font-medium hover:bg-sunken"
            >
              <Download className="h-4 w-4" aria-hidden />
              Download for Windows
            </a>
          </div>
        ) : (
          <ul className="divide-y divide-line rounded-[12px] border border-line" aria-label="Signed-in desktop apps">
            {devices.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Laptop className="h-5 w-5 shrink-0 text-muted" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{d.name}</p>
                  <p className="text-[13px] text-muted">
                    {PLATFORM[d.platform] ?? d.platform}
                    {d.appVersion ? `, version ${d.appVersion}` : ""}. Last active {d.lastSeen}.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="shrink-0"
                  loading={busy === d.id}
                  disabled={busy !== null}
                  onClick={() => signOut(d)}
                  aria-label={`Sign out ${d.name}`}
                >
                  Sign out
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
