"use client";
import { useState, type ReactNode } from "react";
import { Building2, Users } from "lucide-react";

/** Lets someone pick between starting their own workspace and joining one. */
export function OnboardingChoice({ initial, create, join }: { initial: "create" | "join"; create: ReactNode; join: ReactNode }) {
  const [tab, setTab] = useState(initial);
  const options = [
    { id: "create" as const, icon: Building2, title: "Start a workspace", text: "You run the work: an agency, studio, team or freelance business." },
    { id: "join" as const, icon: Users, title: "Join a team", text: "Someone else runs it, and you track time or follow a client's work." },
  ];
  return (
    <div className="grid gap-6">
      <div role="radiogroup" aria-label="How will you use HourPath?" className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => {
          const on = tab === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setTab(o.id)}
              className={`flex gap-3 rounded-2xl border p-4 text-left transition ${
                on ? "border-[var(--signal-500)] bg-[color-mix(in_oklab,var(--signal-500)_9%,var(--bg-raised))]" : "border-line hover:border-line-strong"
              }`}
            >
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${on ? "portal-icon" : "bg-sunken text-muted"}`}>
                <o.icon className="h-4 w-4" />
              </span>
              <span>
                <span className="block text-sm font-medium">{o.title}</span>
                <span className="mt-0.5 block text-xs text-muted">{o.text}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div>{tab === "create" ? create : join}</div>
    </div>
  );
}
