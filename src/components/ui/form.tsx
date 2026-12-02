"use client";
import { startTransition, useActionState, useEffect, useRef, type FormEvent, type FormHTMLAttributes, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { FieldErrorsContext } from "./field";
import { useToast } from "./toast";
import { cn } from "@/lib/cn";

type Props = Omit<FormHTMLAttributes<HTMLFormElement>, "action" | "children"> & {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  children: ReactNode | ((state: ActionState, pending: boolean) => ReactNode);
  /** Toast the success message (default true). */
  toastSuccess?: boolean;
  /** Show the error banner inside the form (default true). Errors also toast when false. */
  inlineError?: boolean;
  resetOnSuccess?: boolean;
  onSuccess?: (state: ActionState) => void;
};

/**
 * Progressive-enhancement form bound to a server action. Works without
 * JavaScript; with it, shows pending state, field errors and toasts.
 */
export function ActionForm({ action, children, toastSuccess = true, inlineError = true, resetOnSuccess, onSuccess, className, ...rest }: Props) {
  const [state, formAction, pending] = useActionState(action, initialActionState);
  const ref = useRef<HTMLFormElement>(null);
  const { toast } = useToast();
  const seen = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!state.at || seen.current === state.at) return;
    seen.current = state.at;
    if (state.ok) {
      if (toastSuccess && state.message) toast({ tone: "success", title: state.message });
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.(state);
    } else if (state.error && !inlineError) {
      toast({ tone: "error", title: state.error });
    }
  }, [state, toast, toastSuccess, resetOnSuccess, onSuccess, inlineError]);

  return (
    <FieldErrorsContext.Provider value={state.fieldErrors}>
      <form
        ref={ref}
        action={formAction}
        // Submitting through a transition (instead of letting React reset the
        // form) keeps what the person typed when the server returns an error.
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
          startTransition(() => formAction(fd));
        }}
        className={cn("grid gap-4", className)}
        noValidate
        {...rest}
      >
        {inlineError && !state.ok && state.error && (
          <div role="alert" className="flex items-start gap-2.5 rounded-[10px] border border-[color-mix(in_oklab,var(--danger)_30%,transparent)] bg-danger-soft px-3 py-2.5 text-[13px] text-fg">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
            <span>{state.error}</span>
          </div>
        )}
        {typeof children === "function" ? children(state, pending) : children}
      </form>
    </FieldErrorsContext.Provider>
  );
}
