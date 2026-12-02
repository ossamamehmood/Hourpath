import Link from "next/link";

/** Shown instead of auth/app pages while the production database isn't connected yet. */
export function SetupNotice() {
  return (
    <div className="mx-auto max-w-md py-10">
      <span className="mb-5 inline-block h-3 w-3 rounded-full bg-[var(--amber-500)]" aria-hidden />
      <h1 className="font-display text-[32px] font-semibold leading-tight">HourPath is almost ready</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        Accounts open as soon as the database finishes connecting. Nothing is wrong on your side. Please check back shortly.
      </p>
      <Link href="/" className="mt-6 inline-block text-sm font-medium underline underline-offset-4">Back to the homepage</Link>
    </div>
  );
}
