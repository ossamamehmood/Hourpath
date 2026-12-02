"use client";
import { Button } from "@/components/ui/button";

export default function WorkspaceError({ reset, error }: { reset: () => void; error: Error & { digest?: string } }) {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <p className="eyebrow">Something went wrong</p>
      <h1 className="mt-2 font-display text-3xl font-semibold">We couldn&apos;t load this page</h1>
      <p className="mt-2 text-sm text-muted">
        Your data is safe. Try again, and if it keeps happening, share this reference with support:{" "}
        <code className="font-mono text-xs">{error.digest ?? "n/a"}</code>
      </p>
      <Button onClick={reset} className="mt-6">Try again</Button>
    </div>
  );
}
