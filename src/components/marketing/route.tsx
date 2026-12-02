"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The route continues the stem of the logo's "h" (nav logo sits 32px into the
 * container; the stem is ~6.75px into the 24px symbol, so the rail is at 38px).
 * The route: one ink line running down the page, drawn as you scroll, with the
 * lime "now" node riding along it. Each section is a stop on an agency's day.
 * Desktop only; on small screens the stops show inline above each section.
 */
export function Route({ children }: { children: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = wrap.current;
    const ln = line.current;
    if (!el || !ln) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      ln.style.transform = "scaleY(1)";
      return;
    }
    let kill = () => {};
    (async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      gsap.registerPlugin(ScrollTrigger);
      const tween = gsap.fromTo(
        ln,
        { scaleY: 0 },
        { scaleY: 1, ease: "none", scrollTrigger: { trigger: el, start: "top 55%", end: "bottom 55%", scrub: 0.6 } },
      );
      // Stops light up as the route reaches them.
      const stops = gsap.utils.toArray<HTMLElement>("[data-stop]", el).map((s) =>
        ScrollTrigger.create({ trigger: s, start: "top 56%", end: "bottom 56%", toggleClass: { targets: s, className: "is-reached" } }),
      );
      kill = () => {
        tween.scrollTrigger?.kill();
        tween.kill();
        stops.forEach((s) => s.kill());
      };
    })();
    return () => kill();
  }, []);
  return (
    <div ref={wrap} className="relative">
      <div aria-hidden className="pointer-events-none absolute bottom-0 left-[max(38px,calc((100vw-1280px)/2+38px))] top-[42px] z-10 hidden w-[2px] md:block">
        {/* White + difference blend: reads as ink on paper and as paper on ink sections. */}
        <div className="absolute inset-0 bg-white opacity-[0.12] mix-blend-difference" />
        <div ref={line} className="absolute inset-0 origin-top scale-y-0 bg-white mix-blend-difference" />
        <div className="sticky top-[56vh] -ml-[7px] h-4 w-4">
          <span className="absolute inset-0 rounded-full bg-[var(--signal-500)] shadow-[0_0_0_6px_color-mix(in_oklab,var(--signal-500)_22%,transparent)]" />
        </div>
      </div>
      {children}
    </div>
  );
}

/** A stop on the route: the time of day, then the section's content. */
export function Stop({ time, children, id, className, tone = "paper" }: { time: string; children: ReactNode; id?: string; className?: string; tone?: "paper" | "ink" }) {
  return (
    <section id={id} data-stop data-theme={tone === "ink" ? "dark" : undefined} className={cn("group/stop relative scroll-mt-20", tone === "ink" && "bg-bg text-fg", className)}>
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8 md:pl-[104px]">
        <div className="relative pt-24 md:pt-32">
          <span
            aria-hidden
            className="absolute -left-[72px] top-[calc(6rem+4px)] hidden h-3.5 w-3.5 rounded-full border-2 border-line-strong bg-bg transition-colors duration-500 group-[.is-reached]/stop:border-fg group-[.is-reached]/stop:bg-fg md:top-[calc(8rem+4px)] md:block"
          />
          <p className="mb-5 font-mono text-[13px] tabular text-subtle transition-colors duration-500 group-[.is-reached]/stop:text-fg">{time}</p>
          {children}
        </div>
      </div>
    </section>
  );
}
