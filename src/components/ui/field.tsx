"use client";
import { createContext, forwardRef, useContext, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

/** Field errors from the nearest ActionForm, keyed by input name. */
export const FieldErrorsContext = createContext<Record<string, string> | undefined>(undefined);

const control =
  "w-full rounded-[10px] border border-line-strong bg-raised px-3 text-sm text-fg shadow-[inset_0_1px_2px_rgb(0_0_0/0.04)] " +
  "placeholder:text-subtle transition-[border-color,box-shadow] duration-[var(--dur-1)] " +
  "hover:border-[color-mix(in_oklab,var(--fg)_30%,transparent)] " +
  "focus:border-focus focus:outline-none focus:ring-[3px] focus:ring-[color-mix(in_oklab,var(--focus)_22%,transparent)] " +
  "disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-danger aria-[invalid=true]:ring-danger-soft";

type FieldProps = {
  label: ReactNode;
  name?: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  className?: string;
  children: (props: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => ReactNode;
};

export function Field({ label, name, hint, error, optional, className, children }: FieldProps) {
  const id = useId();
  const errors = useContext(FieldErrorsContext);
  const message = error ?? (name ? errors?.[name] : undefined);
  const describedBy = [hint ? `${id}-hint` : null, message ? `${id}-err` : null].filter(Boolean).join(" ") || undefined;
  return (
    // content-start: next to a taller field (one with a hint), the label and
    // control stay at the top instead of spreading out.
    <div className={cn("grid content-start gap-1.5", className)}>
      <label htmlFor={id} className="flex items-baseline justify-between text-[13px] font-medium text-fg">
        <span>{label}</span>
        {optional && <span className="text-xs font-normal text-subtle">Optional</span>}
      </label>
      {children({ id, "aria-invalid": message ? true : undefined, "aria-describedby": describedBy })}
      {hint && !message && (
        <p id={`${id}-hint`} className="text-xs text-subtle">
          {hint}
        </p>
      )}
      {message && (
        <p id={`${id}-err`} role="alert" className="text-xs font-medium text-danger">
          {message}
        </p>
      )}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cn(control, "h-10", className)} {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cn(control, "min-h-[88px] resize-y py-2.5 leading-relaxed", className)} {...props} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...props }, ref) {
  return (
    <span className="relative block">
      <select ref={ref} className={cn(control, "h-10 cursor-pointer appearance-none pr-9", className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
    </span>
  );
});

export function Checkbox({ label, hint, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; hint?: ReactNode }) {
  const id = useId();
  return (
    <label htmlFor={id} className={cn("flex cursor-pointer items-start gap-3", className)}>
      <span className="relative mt-0.5 grid h-4 w-4 shrink-0 place-items-center">
        <input
          id={id}
          type="checkbox"
          className="peer absolute inset-0 cursor-pointer appearance-none rounded-[5px] border border-line-strong bg-raised transition checked:border-fg checked:bg-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          {...props}
        />
        <svg viewBox="0 0 16 16" className="pointer-events-none relative hidden h-3.5 w-3.5 text-bg peer-checked:block" aria-hidden>
          <path d="M3.5 8.5l2.75 2.75L12.5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="grid gap-0.5 text-sm">
        <span className="font-medium text-fg">{label}</span>
        {hint && <span className="text-xs text-subtle">{hint}</span>}
      </span>
    </label>
  );
}

export function Switch({ label, hint, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; hint?: ReactNode }) {
  const id = useId();
  return (
    <label htmlFor={id} className={cn("flex cursor-pointer items-start justify-between gap-6", className)}>
      <span className="grid gap-0.5 text-sm">
        <span className="font-medium text-fg">{label}</span>
        {hint && <span className="text-xs leading-relaxed text-subtle">{hint}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input id={id} type="checkbox" role="switch" className="peer sr-only" {...props} />
        <span className="h-6 w-10 rounded-full border border-line-strong bg-sunken transition-colors duration-[var(--dur-2)] peer-checked:border-transparent peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus" />
        <span className="absolute left-[3px] top-[3px] h-[18px] w-[18px] rounded-full bg-raised shadow-2 transition-transform duration-[var(--dur-2)] ease-[var(--ease-spring)] peer-checked:translate-x-4" />
      </span>
    </label>
  );
}
