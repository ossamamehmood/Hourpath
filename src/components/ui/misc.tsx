import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { initials, PROJECT_COLOR_VAR } from "@/lib/format";

export function Panel({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-2xl border border-line bg-raised shadow-1", className)} {...props} />;
}

export function PanelHeader({ title, description, action, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pb-3 pt-4", className)}>
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

type Tone = "neutral" | "accent" | "secondary" | "warning" | "danger" | "outline";
const tones: Record<Tone, string> = {
  neutral: "bg-sunken text-muted",
  accent: "bg-accent-soft text-accent-text",
  secondary: "bg-[color-mix(in_oklab,var(--secondary)_16%,transparent)] text-secondary-text",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  outline: "border border-line-strong text-muted",
};

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={cn("inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-[11.5px] font-medium", tones[tone], className)}>{children}</span>;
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
        <div className="relative mb-5 grid h-14 w-14 place-items-center rounded-2xl border border-line bg-sunken text-muted">
          {icon}
          <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-signal ring-4 ring-[var(--bg-raised)]" />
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
      <span className="font-display tabular text-[28px] font-semibold leading-none tracking-[-0.03em]">{value}</span>
      {sub && <span className="text-xs text-muted">{sub}</span>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line-strong bg-sunken px-1.5 py-0.5 font-mono text-[11px] text-muted">{children}</kbd>;
}

export function PageHeader({ title, description, actions, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h1 className="font-display text-[28px] font-semibold leading-tight md:text-[32px]">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Progress({ value, max, tone = "accent", className, label }: { value: number; max: number; tone?: "accent" | "warning" | "danger" | "secondary"; className?: string; label?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const color = { accent: "var(--chart-billable)", warning: "var(--amber-500)", danger: "var(--coral-500)", secondary: "var(--secondary)" }[tone];
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-sunken", className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="h-full rounded-full transition-[width] duration-700 ease-[var(--ease-out)]" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function Table({ className, ...props }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full border-collapse text-sm [&_td]:px-5 [&_td]:py-3 [&_th]:px-5 [&_th]:py-2.5", className)} {...props} />
    </div>
  );
}

export function Th({ className, ...props }: HTMLAttributes<HTMLTableCellElement>) {
  return <th className={cn("border-b border-line text-left text-[11.5px] font-medium uppercase tracking-[0.06em] text-subtle", className)} {...props} />;
}

export function Td({ className, ...props }: HTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("border-b border-line align-middle", className)} {...props} />;
}
