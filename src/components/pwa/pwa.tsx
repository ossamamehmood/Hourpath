"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Download, Share, SquarePlus, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/* ------------------------------------------------------------------------ */
/* Install state, shared across components                                   */
/* ------------------------------------------------------------------------ */

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: PromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
function isIos() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** What this browser can do: install with a button, install by hand (iPhone), or nothing. */
export function useInstall() {
  const mode = useSyncExternalStore(
    subscribe,
    () => (isStandalone() ? "installed" : deferred ? "prompt" : isIos() ? "ios" : "none"),
    () => "none" as const,
  ) as "installed" | "prompt" | "ios" | "none";
  const install = async () => {
    if (!deferred) return false;
    await deferred.prompt();
    const choice = await deferred.userChoice.catch(() => ({ outcome: "dismissed" as const }));
    deferred = null;
    emit();
    return choice.outcome === "accepted";
  };
  return { mode, install };
}

/** Registers the service worker and listens for the install prompt. Mounted once, in the root layout. */
export function PwaRegister() {
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      deferred = e as PromptEvent;
      emit();
    };
    const onInstalled = () => {
      deferred = null;
      emit();
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    // Local development and the test servers run without it.
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    if ("serviceWorker" in navigator && !local) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

/* ------------------------------------------------------------------------ */
/* In-app install card (phones), offline notice                              */
/* ------------------------------------------------------------------------ */

const DISMISS_KEY = "hp-install-dismissed";

function readDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    return Date.now() - at < 30 * 86_400_000;
  } catch {
    return false;
  }
}

/** A small card on phones offering to add HourPath to the home screen. Dismissed for 30 days. */
export function InstallCard() {
  const { mode, install } = useInstall();
  const phone = useSyncExternalStore(
    (l) => {
      const m = window.matchMedia("(max-width: 1023px) and (pointer: coarse)");
      m.addEventListener("change", l);
      return () => m.removeEventListener("change", l);
    },
    () => window.matchMedia("(max-width: 1023px) and (pointer: coarse)").matches,
    () => false,
  );
  const [dismissed, setDismissed] = useState(true);
  const [howto, setHowto] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDismissed(readDismissed()), 2500);
    return () => clearTimeout(t);
  }, []);
  const close = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
  };
  const show = phone && !dismissed && (mode === "prompt" || mode === "ios");

  return (
    <AnimatePresence>
      {show && (
        <motion.aside
          aria-label="Install HourPath"
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          transition={{ type: "spring", stiffness: 320, damping: 30 }}
          className="fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-50 rounded-[1.25rem] border border-white/10 bg-[#0f140c] p-4 text-white shadow-[0_24px_60px_-20px_rgb(0_0_0/0.8)]"
        >
          <div className="flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- tiny static icon */}
            <img src="/brand/app-icon-192.png" alt="" width={44} height={44} className="rounded-xl" />
            <div className="min-w-0 flex-1">
              <p className="font-display text-[15px] font-semibold tracking-[-0.02em]">Add HourPath to your home screen</p>
              <p className="mt-0.5 text-[13px] leading-snug text-white/65">Opens full screen like an app, with shortcuts to your timer and timesheet.</p>
            </div>
            <button type="button" onClick={close} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white/50 hover:bg-white/10 hover:text-white" aria-label="Not now">
              <X className="h-4 w-4" />
            </button>
          </div>
          {mode === "prompt" ? (
            <Button
              variant="accent"
              className="mt-3 w-full"
              icon={<Download className="h-4 w-4" />}
              onClick={async () => {
                if (await install()) close();
              }}
            >
              Install app
            </Button>
          ) : howto ? (
            <ol className="mt-3 grid gap-2 rounded-xl bg-white/[0.06] p-3 text-[13.5px]">
              <li className="flex items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--signal-400)] text-[12px] font-semibold text-ink-950">1</span>
                Tap <Share className="h-4 w-4 text-[var(--signal-400)]" aria-label="Share" /> in Safari&apos;s toolbar
              </li>
              <li className="flex items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--signal-400)] text-[12px] font-semibold text-ink-950">2</span>
                Choose <SquarePlus className="h-4 w-4 text-[var(--signal-400)]" aria-hidden /> Add to Home Screen
              </li>
            </ol>
          ) : (
            <Button variant="accent" className="mt-3 w-full" icon={<SquarePlus className="h-4 w-4" />} onClick={() => setHowto(true)}>
              Show me how
            </Button>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

/** "Install app" for menus: only rendered when this browser can install with a button. */
export function InstallMenuButton({ className }: { className?: string }) {
  const { mode, install } = useInstall();
  if (mode !== "prompt") return null;
  return (
    <button type="button" onClick={() => void install()} className={className}>
      <Download className="h-4 w-4" aria-hidden />
      Install app
    </button>
  );
}

/** A pill at the top while the connection is down. */
export function OfflineNotice() {
  const online = useSyncExternalStore(
    (l) => {
      window.addEventListener("online", l);
      window.addEventListener("offline", l);
      return () => {
        window.removeEventListener("online", l);
        window.removeEventListener("offline", l);
      };
    },
    () => navigator.onLine,
    () => true,
  );
  return (
    <AnimatePresence>
      {!online && (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          className="fixed left-1/2 top-[calc(10px+env(safe-area-inset-top))] z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full border border-[color-mix(in_oklab,var(--amber-500)_60%,transparent)] bg-[#17140a] px-4 py-2 text-[13px] font-medium text-[#f7e3b0] shadow-2"
        >
          <WifiOff className="h-4 w-4" aria-hidden />
          You&apos;re offline. Your timer keeps running.
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Shows a dot on the installed app's icon while a timer runs (where supported). */
export function useAppBadge(running: boolean) {
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!nav.setAppBadge) return;
    (running ? nav.setAppBadge() : nav.clearAppBadge?.())?.catch(() => {});
  }, [running]);
}

/** On the Download page: a real install button where the browser offers one. */
export function InstallPhoneButton() {
  const { mode, install } = useInstall();
  if (mode === "installed") return <p className="mt-6 text-sm font-medium text-accent-text">HourPath is installed on this device.</p>;
  if (mode !== "prompt") return null;
  return (
    <Button variant="accent" size="md" className="mt-6" icon={<Download className="h-4 w-4" />} onClick={() => void install()}>
      Install HourPath
    </Button>
  );
}
