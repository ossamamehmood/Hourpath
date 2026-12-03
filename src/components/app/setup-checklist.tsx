"use client";
import Link from "next/link";
import { useTransition } from "react";
import { Check } from "lucide-react";
import { hideSetupAction } from "@/app/app/actions";
import { Panel } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";

export type SetupStep = { key: string; title: string; body: string; href: string; action: string; done: boolean; optional?: boolean };

/**
 * The first things a new workspace needs, in order. Each step ticks itself
 * off from real data; the next one to do carries the button.
 */
export function SetupChecklist({ slug, steps }: { slug: string; steps: SetupStep[] }) {
  const [pending, start] = useTransition();
  const required = steps.filter((s) => !s.optional);
  const doneCount = required.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  return (
    <Panel aria-labelledby="setup-title" role="region">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pb-3 pt-4">
        <div className="min-w-0 flex-1 basis-56">
          <h2 id="setup-title" className="text-[15px] font-semibold tracking-[-0.01em]">Get set up</h2>
          <p className="mt-0.5 text-[13px] text-muted">
            {doneCount} of {required.length} done. Each step ticks itself off.
          </p>
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() => start(() => hideSetupAction(slug))}
          className="text-[13px] text-muted underline-offset-4 hover:text-fg hover:underline disabled:opacity-50"
        >
          Hide this
        </button>
      </div>
      <div className="mx-5 mb-1 flex gap-1" aria-hidden>
        {required.map((s) => (
          <span key={s.key} className={cn("h-1 flex-1 rounded-full", s.done ? "bg-[var(--accent)]" : "bg-[var(--line-strong)]")} />
        ))}
      </div>
      <ol className="divide-y divide-[var(--line)]">
        {steps.map((s, i) => {
          const isNext = s.key === next?.key;
          return (
            <li key={s.key} className={cn("grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:flex", isNext && "bg-[color-mix(in_oklab,var(--accent)_9%,transparent)]")}>
              <span
                className={cn(
                  "grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[12px] font-semibold tabular",
                  s.done ? "border-transparent bg-[var(--accent)] text-[var(--accent-fg)]" : isNext ? "border-fg text-fg" : "border-line-strong text-subtle",
                )}
                aria-hidden
              >
                {s.done ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-medium", s.done && "text-muted line-through decoration-[var(--line-strong)]")}>
                  {s.title}
                  {s.optional && <span className="ml-2 text-xs font-normal text-subtle">Optional</span>}
                  <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
                </p>
                {!s.done && <p className="text-[13px] text-muted">{s.body}</p>}
              </div>
              {!s.done && (
                <Link href={s.href} className={buttonClass(isNext ? "primary" : "secondary", "sm", "col-start-2 shrink-0 justify-self-start sm:ml-auto")}>
                  {s.action}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
