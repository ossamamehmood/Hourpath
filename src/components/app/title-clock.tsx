"use client";
import { useEffect } from "react";
import { clock } from "@/lib/format";
import type { RunningDTO } from "./types";
import { elapsed } from "./use-timer";

const PREFIX = /^(?:● |Ⅱ )\d+:\d{2}(?::\d{2})? · /;

/**
 * Shows the running timer in the browser tab title ("● 0:47:12 · Time"), so
 * it's visible from any other tab. The time is always computed from the
 * server's start time, so a throttled background tab catches up on its
 * next update instead of drifting.
 */
export function TitleClock({ running, serverNow }: { running: RunningDTO | null; serverNow: number }) {
  useEffect(() => {
    const strip = () => document.title.replace(PREFIX, "");
    if (!running) {
      document.title = strip();
      return;
    }
    const skew = serverNow - Date.now();
    const paint = () => {
      const mark = running.pauseStartedAt ? "Ⅱ " : "● ";
      document.title = `${mark}${clock(elapsed(running, skew))} · ${strip()}`;
    };
    paint();
    const t = setInterval(paint, 1000);
    // Page navigations replace the title; put the clock back straight away.
    const head = document.querySelector("title");
    const mo = head ? new MutationObserver(() => !PREFIX.test(document.title) && paint()) : null;
    if (head) mo?.observe(head, { childList: true });
    return () => {
      clearInterval(t);
      mo?.disconnect();
      document.title = strip();
    };
  }, [running, serverNow]);
  return null;
}
