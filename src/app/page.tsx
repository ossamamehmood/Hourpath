const commit = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local";
const branch = process.env.VERCEL_GIT_COMMIT_REF ?? "local";
const env = process.env.VERCEL_ENV ?? "development";

export default function Home() {
  return (
    <main className="flex min-h-dvh flex-col justify-between px-6 py-8 sm:px-12 sm:py-12">
      <header className="flex items-center justify-between text-sm">
        <span className="font-medium tracking-tight">HourPath</span>
        <span className="text-muted">In development</span>
      </header>

      <section className="max-w-3xl">
        <h1 className="text-5xl font-semibold leading-[1.05] tracking-tight sm:text-7xl">
          Every hour
          <br />
          has a purpose.
        </h1>
        <p className="mt-6 max-w-xl text-lg text-muted">
          Project-based time tracking for agencies, studios and remote teams.
          The full product is being built right now.
        </p>
      </section>

      <footer className="flex flex-wrap gap-x-6 gap-y-1 font-mono text-xs text-muted">
        <span>env: {env}</span>
        <span>branch: {branch}</span>
        <span>commit: {commit}</span>
      </footer>
    </main>
  );
}
