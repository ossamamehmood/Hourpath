"use client";
import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/cn";

export type ThemePref = "system" | "light" | "dark";
const KEY = "hp-theme";

/**
 * Inline script that runs before paint so the page never flashes the wrong
 * theme. Keep it tiny and dependency-free.
 */
export const themeScript = `(function(){try{var p=localStorage.getItem('${KEY}')||document.documentElement.dataset.pref||'system';var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';document.documentElement.dataset.pref=p;}catch(e){}})();`;

function apply(pref: ThemePref) {
  const dark = pref === "dark" || (pref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.pref = pref;
  window.dispatchEvent(new Event("hp-theme"));
}

function subscribe(cb: () => void) {
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const onSystem = () => {
    if ((localStorage.getItem(KEY) ?? "system") === "system") apply("system");
  };
  mq.addEventListener("change", onSystem);
  window.addEventListener("hp-theme", cb);
  return () => {
    mq.removeEventListener("change", onSystem);
    window.removeEventListener("hp-theme", cb);
  };
}

export function useTheme() {
  const pref = useSyncExternalStore(
    subscribe,
    () => (document.documentElement.dataset.pref as ThemePref) ?? "system",
    () => "system" as ThemePref,
  );
  return {
    pref,
    set(next: ThemePref) {
      localStorage.setItem(KEY, next);
      apply(next);
    },
  };
}

export function ThemeToggle({ className }: { className?: string }) {
  const { pref, set } = useTheme();
  const opts: { v: ThemePref; icon: typeof Sun; label: string }[] = [
    { v: "light", icon: Sun, label: "Light" },
    { v: "dark", icon: Moon, label: "Dark" },
    { v: "system", icon: Monitor, label: "System" },
  ];
  return (
    <div role="radiogroup" aria-label="Theme" className={cn("inline-flex rounded-[10px] border border-line bg-sunken p-0.5", className)}>
      {opts.map(({ v, icon: Icon, label }) => (
        <button
          key={v}
          role="radio"
          aria-checked={pref === v}
          aria-label={label}
          title={label}
          onClick={() => set(v)}
          className={cn(
            "grid h-7 w-8 place-items-center rounded-[8px] text-subtle transition-colors",
            pref === v ? "bg-raised text-fg shadow-1" : "hover:text-fg",
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  );
}

function useResolvedDark() {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.theme === "dark",
    () => false,
  );
}

/** One round button that flips between light and dark, with the icon turning over. */
export function ThemeSwitch({ className }: { className?: string }) {
  const dark = useResolvedDark();
  const { set } = useTheme();
  return (
    <button
      type="button"
      onClick={() => set(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      className={cn(
        "group relative grid h-9 w-9 place-items-center overflow-hidden rounded-full border border-line-strong text-fg transition-[border-color,background-color] duration-200 hover:border-[var(--signal-500)] hover:bg-[color-mix(in_oklab,var(--signal-500)_14%,transparent)]",
        className,
      )}
    >
      <Sun
        className={cn("absolute h-[17px] w-[17px] transition-all duration-500 ease-[var(--ease-out)]", dark ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-50 opacity-0")}
        strokeWidth={1.8}
        aria-hidden
      />
      <Moon
        className={cn("absolute h-[16px] w-[16px] transition-all duration-500 ease-[var(--ease-out)]", dark ? "rotate-90 scale-50 opacity-0" : "rotate-0 scale-100 opacity-100")}
        strokeWidth={1.8}
        aria-hidden
      />
    </button>
  );
}
