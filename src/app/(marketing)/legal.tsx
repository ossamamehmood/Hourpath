export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-[72ch] px-5 pb-24 pt-36 sm:px-8">
      <h1 className="font-display text-[clamp(2.4rem,5vw,3.6rem)] font-[620] leading-[1] tracking-[-0.045em]">{title}</h1>
      <p className="mt-4 text-[14px] text-subtle">Last updated {updated}</p>
      <div className="mt-6 rounded-xl border border-line bg-sunken p-4 text-[14px] text-muted">
        HourPath is in early access. This document describes how the service works today in plain language. It is not a substitute for advice from a lawyer, and it will be
        reviewed before paid plans launch.
      </div>
      <div className="prose-hp mt-10 grid gap-6 text-[16px] leading-[1.7] [&_h2]:mt-6 [&_h2]:font-display [&_h2]:text-[24px] [&_h2]:font-semibold [&_h2]:tracking-[-0.02em] [&_li]:ml-5 [&_li]:list-disc [&_p]:text-muted [&_ul]:grid [&_ul]:gap-2 [&_ul]:text-muted">
        {children}
      </div>
    </article>
  );
}
