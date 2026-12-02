import { cn } from "@/lib/cn";

/** Shared by server and client components. */
export type ButtonVariant = "primary" | "accent" | "secondary" | "ghost" | "danger" | "link";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

const base =
  "relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap font-medium tracking-[-0.01em] " +
  "transition-[background-color,color,box-shadow,transform,border-color] duration-[var(--dur-2)] ease-[var(--ease-out)] " +
  "active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-fg text-bg hover:bg-[color-mix(in_oklab,var(--fg)_86%,var(--accent))] shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]",
  accent: "bg-accent text-accent-fg hover:bg-accent-hover shadow-[inset_0_-1px_0_rgb(0_0_0/0.12)]",
  secondary: "bg-raised text-fg border border-line-strong hover:border-[color-mix(in_oklab,var(--fg)_35%,transparent)] shadow-1",
  ghost: "text-muted hover:text-fg hover:bg-sunken",
  danger: "bg-danger text-white hover:brightness-110",
  link: "text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg px-0 h-auto",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-8 rounded-md px-3 text-[13px]",
  md: "h-10 rounded-[10px] px-4 text-sm",
  lg: "h-12 rounded-xl px-5 text-[15px]",
  icon: "h-9 w-9 rounded-[10px]",
};

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cn(base, variants[variant], variant !== "link" && sizes[size], className);
}

