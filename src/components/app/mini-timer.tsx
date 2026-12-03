"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Square } from "lucide-react";
import { clock } from "@/lib/format";
import { cn } from "@/lib/cn";
import { ProjectDot } from "@/components/ui/misc";
import { elapsed, useTick, useTimerController } from "./use-timer";
import type { RunningDTO } from "./types";
import { useAppBadge } from "@/components/pwa/pwa";

/** Header pill: the running timer, visible on every page, in any workspace. */
export function MiniTimer({ running, serverNow, currentSlug }: { running: RunningDTO | null; serverNow: number; currentSlug: string }) {
  const t = useTimerController(running?.workspaceSlug ?? currentSlug, running, serverNow);
  const r = t.running;
  const paused = Boolean(r?.pauseStartedAt);
  const pathname = usePathname();
  useTick(Boolean(r) && !paused);
  // A dot on the installed app's icon while a timer runs.
  useAppBadge(Boolean(r) && !paused);
  // The full timer is already on the Time page.
  if (!r || pathname === `/app/${r.workspaceSlug}/time`) return null;
  return (
    <div className="flex items-center gap-1 rounded-full border border-line bg-raised py-1 pl-3 pr-1 shadow-1">
      <Link href={`/app/${r.workspaceSlug}/time`} className="flex min-w-0 items-center gap-2" title="Open timer">
        {paused ? <span className="h-2 w-2 rounded-full bg-[var(--amber-500)]" /> : <span className="live-dot" />}
        {r.projectName && (
          <span className="hidden max-w-[160px] items-center gap-1.5 truncate text-[12.5px] text-muted sm:flex">
            <ProjectDot color={r.projectColor} className="h-2 w-2" />
            {r.projectName}
          </span>
        )}
        <span suppressHydrationWarning className={cn("font-mono tabular text-[13px] font-medium", paused && "text-warning")}>{clock(elapsed(r, t.skew.current))}</span>
      </Link>
      <button
        onClick={() => void t.stop()}
        className="ml-1 grid h-7 w-7 place-items-center rounded-full bg-fg text-bg transition hover:brightness-110"
        aria-label="Stop timer"
        title="Stop"
      >
        <Square className="h-2.5 w-2.5 fill-current" />
      </button>
    </div>
  );
}
