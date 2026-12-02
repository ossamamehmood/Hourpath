"use client";
import { useEffect, useRef } from "react";

const FRAGMENTS = [
  { t: "timesheet_v7_FINAL.xlsx", x: -38, y: -70, r: -9 },
  { t: "“How long did the logo take?”", x: 120, y: -20, r: 6 },
  { t: "Calendar: “deep work” 2–5pm", x: -90, y: 40, r: 4 },
  { t: "Forgot to start the timer", x: 60, y: 90, r: -5 },
  { t: "Invoice: 30h? 40h?", x: 150, y: 150, r: 8 },
];

/**
 * Five places time usually lives. As you scroll, the fragments fall into line
 * on the route and become one ordered record.
 */
export function Scatter() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let kill = () => {};
    (async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      gsap.registerPlugin(ScrollTrigger);
      const items = gsap.utils.toArray<HTMLElement>("[data-frag]", el);
      const tl = gsap.timeline({ scrollTrigger: { trigger: el, start: "top 75%", end: "bottom 45%", scrub: 0.8 } });
      items.forEach((it, i) => {
        const f = FRAGMENTS[i];
        tl.fromTo(
          it,
          { x: f.x, y: f.y, rotate: f.r, opacity: 0.55 },
          { x: 0, y: 0, rotate: 0, opacity: 1, ease: "power2.out", duration: 1 },
          i * 0.08,
        );
      });
      tl.fromTo("[data-frag-line]", { scaleY: 0 }, { scaleY: 1, ease: "none", duration: 0.6 }, 0.6);
      tl.fromTo("[data-frag-tag]", { opacity: 0, x: -6 }, { opacity: 1, x: 0, stagger: 0.06, duration: 0.3 }, 0.8);
      kill = () => {
        tl.scrollTrigger?.kill();
        tl.kill();
      };
    })();
    return () => kill();
  }, []);

  const tags = ["Acme · 1h 24m", "Acme · 3h 10m", "Northwind · 2h 00m", "Recovered from memory: 45m", "Acme · billed 38h 20m"];
  return (
    <div ref={box} className="relative mx-auto w-full max-w-md py-6" aria-hidden>
      <div data-frag-line className="absolute bottom-6 left-[11px] top-6 w-[2px] origin-top bg-fg" />
      <ul className="relative grid gap-3">
        {FRAGMENTS.map((f, i) => (
          <li key={f.t} className="flex items-center gap-4">
            <span className="relative z-10 h-6 w-6 shrink-0 rounded-full border-2 border-fg bg-bg" />
            <span data-frag className="flex min-w-0 flex-1 items-center justify-between gap-4 rounded-xl border border-line bg-raised px-4 py-3 text-[14px] shadow-1 will-change-transform">
              <span className="truncate">{f.t}</span>
              <span data-frag-tag className="shrink-0 font-mono text-[12px] tabular text-muted">{tags[i]}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
