"use client";
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/cn";

/**
 * A panel that opens in the browser's top layer (the Popover API), so no
 * parent's `overflow: hidden`, stacking context or open <dialog> can clip or
 * cover it. It is placed against `anchor`, below it when there is room and
 * above it when there isn't, and kept inside the viewport while the page
 * scrolls or resizes.
 */
export function Floating({
  anchor,
  children,
  align = "start",
  gap = 6,
  className,
  panelRef,
  id,
  role,
  label,
}: {
  anchor: RefObject<HTMLElement | null>;
  children: ReactNode;
  align?: "start" | "end";
  gap?: number;
  className?: string;
  panelRef?: RefObject<HTMLDivElement | null>;
  id?: string;
  role?: string;
  label?: string;
}) {
  const own = useRef<HTMLDivElement>(null);
  const ref = panelRef ?? own;

  useLayoutEffect(() => {
    const panel = ref.current;
    const target = anchor.current;
    if (!panel || !target) return;
    // Show in the top layer where supported; otherwise fixed positioning
    // still escapes overflow clipping.
    try {
      if (!panel.matches(":popover-open")) panel.showPopover();
    } catch {
      /* Popover API unavailable: the fixed position below still applies. */
    }

    let frame = 0;
    const place = () => {
      frame = 0;
      const a = target.getBoundingClientRect();
      const p = panel.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const margin = 8;
      const below = vh - a.bottom - gap - margin;
      const above = a.top - gap - margin;
      const openUp = p.height > below && above > below;
      const top = openUp ? Math.max(margin, a.top - gap - p.height) : Math.min(a.bottom + gap, vh - margin - Math.min(p.height, vh - 2 * margin));
      let left = align === "end" ? a.right - p.width : a.left;
      left = Math.min(Math.max(margin, left), vw - margin - p.width);
      panel.style.top = `${Math.round(top)}px`;
      panel.style.left = `${Math.round(left)}px`;
      panel.style.maxHeight = `${Math.round((openUp ? above : below) + gap)}px`;
      panel.dataset.side = openUp ? "top" : "bottom";
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    place();
    const ro = new ResizeObserver(schedule);
    ro.observe(panel);
    ro.observe(target);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      try {
        if (panel.matches(":popover-open")) panel.hidePopover();
      } catch {
        /* nothing to hide */
      }
    };
  }, [anchor, ref, align, gap]);

  return (
    <div
      ref={ref}
      id={id}
      role={role}
      aria-label={label}
      popover="manual"
      className={cn(
        // Reset the UA popover styles; position is set in place() above.
        "fixed inset-auto m-0 overflow-auto rounded-xl border border-line bg-raised p-0 text-fg shadow-3",
        "hp-float-in",
        className,
      )}
      style={{ top: 0, left: 0 }}
    >
      {children}
    </div>
  );
}
