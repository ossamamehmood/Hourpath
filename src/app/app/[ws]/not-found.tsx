import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <p className="eyebrow">404</p>
      <h1 className="mt-2 font-display text-3xl font-semibold">Nothing on this path</h1>
      <p className="mt-2 text-sm text-muted">This page doesn&apos;t exist, or you don&apos;t have access to it in this workspace.</p>
      <ButtonLink href="/app" className="mt-6" variant="secondary">Back to HourPath</ButtonLink>
    </div>
  );
}
