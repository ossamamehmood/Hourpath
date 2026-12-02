"use client";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * Read a browser-only value (time zone, feature support) without a
 * setState-in-effect round trip. The server renders `serverValue`; the client
 * hydrates with it and then switches to `get()`. `get` must return a stable
 * value (cache arrays at module level).
 */
export function useClientValue<T>(get: () => T, serverValue: T): T {
  return useSyncExternalStore(noop, get, () => serverValue);
}

let zones: string[] | null = null;
export function allTimeZones(): string[] {
  if (!zones) {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
    zones = Array.from(new Set(["UTC", ...list]));
  }
  return zones;
}
const SERVER_ZONES = ["UTC"];
export function useTimeZones(current?: string) {
  const list = useClientValue(allTimeZones, SERVER_ZONES);
  return current && !list.includes(current) ? [current, ...list] : list;
}

export function browserTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
export function useBrowserTimeZone() {
  return useClientValue(browserTimeZone, "UTC");
}

const REDUCE = "(prefers-reduced-motion: reduce)";
function subscribeReduce(cb: () => void) {
  const mq = window.matchMedia(REDUCE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/**
 * Hydration-safe "prefers reduced motion". Motion's own useReducedMotion reads
 * the setting during the first client render, so a server-rendered page
 * hydrates with different starting styles (React error #418). This reports
 * "no preference" until hydration is done, then the real setting. Movement is
 * still suppressed from the start by <MotionConfig reducedMotion="user">.
 */
export function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribeReduce, () => window.matchMedia(REDUCE).matches, () => false);
}
