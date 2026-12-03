import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { initials, PROJECT_COLOR_VAR } from "@/lib/format";

export function Panel({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("hp-panel", className)} {...props} />;
}

export function PanelHeader({ title, description, action, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pb-3 pt-[18px]", className)}>
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="font-display text-[16.5px] font-semibold tracking-[-0.02em]">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

type Tone = "neutral" | "accent" | "secondary" | "warning" | "danger" | "outline";
const tones: Record<Tone, string> = {
  neutral: "bg-sunken text-muted",
  accent: "bg-[color-mix(in_oklab,var(--signal-500)_30%,transparent)] text-accent-text ring-1 ring-inset ring-[color-mix(in_oklab,var(--signal-500)_45%,transparent)]",
  secondary: "bg-[color-mix(in_oklab,var(--secondary)_16%,transparent)] text-secondary-text",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  outline: "border border-line-strong text-muted",
};

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={cn("inline-flex h-[22px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 font-sans text-[11.5px] font-medium tracking-normal", tones[tone], className)}>{children}</span>;
}

export function ProjectDot({ color, className }: { color?: string | null; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-[color-mix(in_oklab,currentColor_0%,var(--bg-raised))]", className)}
      style={{ background: PROJECT_COLOR_VAR[color ?? "ink"] ?? PROJECT_COLOR_VAR.ink }}
    />
  );
}

/** Avatar URL with a version so a new photo replaces the cached one. */
export function avatarSrc(userId: string, version: number | string) {
  return `/api/users/${userId}/avatar?v=${typeof version === "number" ? version : Date.parse(version)}`;
}

export function Avatar({
  name,
  size = 28,
  className,
  userId,
  version,
}: {
  name: string;
  size?: number;
  className?: string;
  /** With a version (the photo's update time), shows the person's photo over their initials. */
  userId?: string;
  version?: number | string | Date | null;
}) {
  // Deterministic tint per name, from the data palette.
  const palette = ["var(--signal-300)", "var(--tide-300)", "#f7d79a", "#f6b9a8", "#bcd5ff", "#dcc6f7"];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const v = version instanceof Date ? version.getTime() : version;
  return (
    <span
      aria-hidden
      className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-medium text-ink-950", className)}
      style={{ width: size, height: size, background: palette[h % palette.length], fontSize: size * 0.38 }}
    >
      {initials(name) || "?"}
      {userId && v ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, auth-checked image; not for the image optimizer
        <img src={avatarSrc(userId, v)} alt="" width={size} height={size} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
    </span>
  );
}

export function EmptyState({ icon, title, body, action, className }: { icon?: ReactNode; title: ReactNode; body?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-14 text-center", className)}>
      {icon && (
        <div className="relative mb-5 grid h-16 w-16 place-items-center rounded-[1.25rem] bg-[linear-gradient(145deg,color-mix(in_oklab,var(--signal-400)_55%,var(--bg-raised)),color-mix(in_oklab,var(--tide-400)_30%,var(--bg-raised)))] text-ink-950 shadow-[0_14px_30px_-16px_rgb(110_138_16/0.7)] animate-[hp-pop_520ms_var(--ease-spring)_both]">
          {icon}
          <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-signal ring-4 ring-[var(--bg-raised)] live-dot" />
        </div>
      )}
      <h3 className="font-display text-lg font-semibold">{title}</h3>
      {body && <p className="mt-1.5 max-w-sm text-sm text-muted">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton h-4", className)} aria-hidden />;
}

export function Stat({ label, value, sub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("grid gap-1", className)}>
      <span className="eyebrow">{label}</span>
      <span className="font-display tabular text-[30px] font-semibold leading-none tracking-[-0.035em]">{value}</span>
      {sub && <span className="text-xs text-muted">{sub}</span>}
    </div>
  );
}

const TINT = { lime: "var(--signal-500)", teal: "var(--tide-400)", amber: "var(--amber-500)", sky: "var(--sky-500)", coral: "var(--coral-500)", plum: "var(--plum-500)" } as const;

/** Style for a Panel used as a tinted tile: <Panel className="portal-tile hp-rise p-5" style={tile("teal", 1)}>. */
export function tile(tint: keyof typeof TINT, index = 0) {
  return { ["--tint" as string]: TINT[tint], ["--i" as string]: index } as React.CSSProperties;
}

/** A coloured stat tile with an icon. Tints: lime, teal, amber, sky, coral, plum. */
export function StatTile({
  label,
  value,
  sub,
  icon,
  tint = "lime",
  index = 0,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  tint?: "lime" | "teal" | "amber" | "sky" | "coral" | "plum";
  index?: number;
  className?: string;
}) {
  const color = { lime: "var(--signal-500)", teal: "var(--tide-400)", amber: "var(--amber-500)", sky: "var(--sky-500)", coral: "var(--coral-500)", plum: "var(--plum-500)" }[tint];
  return (
    <div className={cn("portal-tile hp-rise p-5", className)} style={{ ["--tint" as string]: color, ["--i" as string]: index }}>
      {icon && (
        <span className="portal-icon" aria-hidden>
          {icon}
        </span>
      )}
      <p className={cn("text-[13px] text-muted", icon ? "mt-4" : undefined)}>{label}</p>
      <p className="mt-1 truncate font-display text-[clamp(1.4rem,2.4vw,1.9rem)] font-semibold leading-tight tracking-[-0.035em] tabular">{value}</p>
      {sub && <p className="mt-1 truncate text-xs text-muted">{sub}</p>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line-strong bg-sunken px-1.5 py-0.5 font-mono text-[11px] text-muted">{children}</kbd>;
}

export function PageHeader({ title, description, actions, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && (
          <div className="eyebrow hp-rise mb-2 flex items-center gap-2" style={{ ["--i" as string]: 0 }}>
            <span className="hp-dot" aria-hidden />
            {eyebrow}
          </div>
        )}
        <h1 className="hp-rise font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.04em] md:text-[38px]" style={{ ["--i" as string]: 1 }}>
          {title}
        </h1>
        {description && (
          <p className="hp-rise mt-2 max-w-2xl text-[14px] leading-relaxed text-muted" style={{ ["--i" as string]: 2 }}>
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="hp-rise flex flex-wrap items-center gap-2" style={{ ["--i" as string]: 2 }}>
          {actions}
        </div>
      )}
    </div>
  );
}

export function Progress({ value, max, tone = "accent", className, label }: { value: number; max: number; tone?: "accent" | "warning" | "danger" | "secondary"; className?: string; label?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const color = {
    accent: "linear-gradient(90deg, var(--signal-600), var(--signal-400))",
    warning: "linear-gradient(90deg, var(--amber-700), var(--amber-500))",
    danger: "linear-gradient(90deg, var(--coral-700), var(--coral-500))",
    secondary: "linear-gradient(90deg, var(--tide-700), var(--tide-400))",
  }[tone];
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-sunken", className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="h-full rounded-full transition-[width] duration-700 ease-[var(--ease-out)]" style={{ width: `${pct}%` }}>
        <div className="hp-grow h-full w-full rounded-full" style={{ background: color }} />
      </div>
    </div>
  );
}

export function Table({ className, ...props }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto">
      <table
        className={cn(
          "w-full border-collapse text-sm [&_td]:px-5 [&_td]:py-3 [&_th]:px-5 [&_th]:py-2.5 [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-[color-mix(in_oklab,var(--signal-500)_7%,transparent)]",
          className,
        )}
        {...props}
      />
    </div>
  );
}

export function Th({ className, ...props }: HTMLAttributes<HTMLTableCellElement>) {
  return <th className={cn("border-b border-line text-left text-[12.5px] font-medium text-muted", className)} {...props} />;
}

export function Td({ className, ...props }: HTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("border-b border-line align-middle", className)} {...props} />;
}
