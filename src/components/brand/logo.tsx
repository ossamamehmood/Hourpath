import type { SVGProps } from "react";

/**
 * The HourPath symbol, "the route".
 * A single lowercase h drawn as a path: the stem is the day, the arch is the
 * work, and the right leg stops short of the baseline and becomes a node, the
 * present moment. No clock face, no stopwatch.
 * Geometry is on a 32 unit grid; see docs/LOGO_GUIDELINES.md.
 */
export const SYMBOL_PATHS = {
  stem: "M9 4.75V27.25",
  arch: "M9 17.25c0-4.4 3.2-7.25 7.25-7.25s7 2.85 7 7.25v2.5",
  node: { cx: 23.25, cy: 25.75, r: 2.75 },
} as const;

type SymbolProps = SVGProps<SVGSVGElement> & {
  /** "auto" uses currentColor for the route and lime for the node. */
  tone?: "auto" | "mono";
  title?: string;
};

export function LogoSymbol({ tone = "auto", title = "HourPath", ...props }: SymbolProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" role="img" aria-label={title} {...props}>
      <path d={SYMBOL_PATHS.stem} stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" />
      <path d={SYMBOL_PATHS.arch} stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" />
      <circle
        {...SYMBOL_PATHS.node}
        fill={tone === "mono" ? "currentColor" : "var(--signal-500, #c3ea3b)"}
      />
    </svg>
  );
}

type LogoProps = {
  className?: string;
  tone?: "auto" | "mono";
  /** Hide the wordmark, show the symbol only. */
  symbolOnly?: boolean;
};

export function Logo({ className, tone = "auto", symbolOnly }: LogoProps) {
  return (
    <span className={`inline-flex items-center gap-2 ${className ?? ""}`}>
      <LogoSymbol tone={tone} className="h-[1.6em] w-[1.6em] shrink-0" aria-hidden={!symbolOnly} />
      {!symbolOnly && (
        <span className="font-display text-[1.25em] font-[650] leading-none tracking-[-0.045em]">
          hourpath
        </span>
      )}
    </span>
  );
}
