import Link from "next/link";
import { Download } from "lucide-react";
import { DESKTOP_CHECKSUMS_URL, DESKTOP_DIRECT_PATH, DESKTOP_RELEASES_URL, DESKTOP_VERSION } from "@/lib/desktop";

export const metadata = {
  title: "HourPath for Windows",
  description: "The HourPath timer in your Windows tray, with optional screenshots of every screen and activity levels your workspace controls.",
  alternates: { canonical: "/download" },
};

const STEPS: { title: string; body: React.ReactNode }[] = [
  {
    title: "Run the installer",
    body: "It installs for your Windows account only, so you don't need admin rights. It takes a few seconds.",
  },
  {
    title: "Get past the blue warning, once",
    body: (
      <>
        Windows may say &ldquo;Windows protected your PC&rdquo;. That&apos;s because the installer isn&apos;t code-signed yet, not because something is wrong. Click{" "}
        <strong className="font-medium text-fg">More info</strong>, then <strong className="font-medium text-fg">Run anyway</strong>. To double-check the file, compare it with the{" "}
        <a href={DESKTOP_CHECKSUMS_URL} className="underline underline-offset-4">published checksum</a>.
      </>
    ),
  },
  {
    title: "Sign in",
    body: "Approve the app in your browser with a short code, or type your email and password. New here? Create an account on the website first.",
  },
  {
    title: "Start the timer and get on with it",
    body: "Close the window and HourPath keeps running in the tray, next to the clock. It's the same timer as the website, so you can stop it from either.",
  },
];

const RECORDS: { what: string; when: string }[] = [
  { what: "Time on the timer", when: "Always, while it runs" },
  { what: "Screenshots of every screen, at random times", when: "Only if your workspace turns them on" },
  { what: "Activity level: a count of key presses and clicks", when: "Only if your workspace turns it on" },
  { what: "Names of the apps you use", when: "Only if your workspace turns it on" },
  { what: "Window titles, which can include web page titles", when: "Only if your workspace turns them on" },
];

export default function DownloadPage() {
  return (
    <article className="mx-auto max-w-[1180px] px-5 pb-24 pt-32 sm:px-8 md:pt-36">
      <div className="grid items-center gap-14 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div>
          <h1 className="font-display text-[clamp(2.8rem,6.5vw,5.2rem)] font-[620] leading-[0.95] tracking-[-0.05em]">HourPath for Windows</h1>
          <p className="mt-6 max-w-[34rem] text-[clamp(1.05rem,1.4vw,1.2rem)] leading-relaxed text-muted">
            The same timer, one click away in your tray. When your workspace asks for it, the app also takes screenshots of every screen and records activity levels, which a browser
            tab can&apos;t do reliably.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <a
              href={DESKTOP_DIRECT_PATH}
              download
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-fg px-6 text-[15px] font-medium text-bg transition hover:opacity-90 active:scale-[0.98]"
            >
              <Download className="h-4 w-4" aria-hidden />
              Download for Windows
            </a>
            <Link href="/signup" className="inline-flex h-12 items-center rounded-xl px-4 text-[15px] font-medium underline decoration-line-strong underline-offset-[6px] transition hover:decoration-fg">
              No account yet? Create one
            </Link>
          </div>
          <p className="mt-5 text-[13px] text-subtle">
            Version {DESKTOP_VERSION}. Windows 10 and 11, 64-bit. Free during early access.{" "}
            <a href={DESKTOP_RELEASES_URL} className="underline underline-offset-4">Release notes</a>
          </p>
        </div>
        <div className="mx-auto w-full max-w-[340px]">
          <div className="overflow-hidden rounded-[22px] border border-line-strong shadow-[0_30px_80px_-30px_rgb(0_0_0/0.45)]">
            {/* eslint-disable-next-line @next/next/no-img-element -- a fixed product shot; two themes */}
            <img src="/images/desktop-app-light.webp" width={400} height={600} alt="The HourPath app with a timer running on a client project" className="block w-full dark:hidden" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/desktop-app-dark.webp" width={400} height={600} alt="The HourPath app with a timer running on a client project" className="hidden w-full dark:block" />
          </div>
        </div>
      </div>

      <section aria-labelledby="setup" className="mt-28 grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <h2 id="setup" className="font-display text-[clamp(2rem,4vw,3rem)] font-[620] leading-[1] tracking-[-0.04em]">Set up in a couple of minutes</h2>
        <ol className="grid gap-8">
          {STEPS.map((s, i) => (
            <li key={s.title} className="grid grid-cols-[2.5rem_1fr] gap-x-4">
              <span className="font-display text-[22px] font-semibold tabular text-subtle" aria-hidden>{i + 1}</span>
              <div>
                <h3 className="text-[17px] font-medium">{s.title}</h3>
                <p className="mt-1.5 max-w-[60ch] leading-relaxed text-muted">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="records" className="mt-28 grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div>
          <h2 id="records" className="font-display text-[clamp(2rem,4vw,3rem)] font-[620] leading-[1] tracking-[-0.04em]">What it records</h2>
          <p className="mt-5 max-w-[40ch] leading-relaxed text-muted">
            Nothing at all unless your timer is running. The app shows you what your workspace has switched on, and the server enforces it again, so a changed app can&apos;t collect
            more.
          </p>
        </div>
        <div className="overflow-hidden rounded-[22px] border border-line bg-raised">
          <table className="w-full text-[14px]">
            <caption className="sr-only">What the Windows app records</caption>
            <tbody>
              {RECORDS.map((r) => (
                <tr key={r.what} className="border-b border-line">
                  <th scope="row" className="px-5 py-3.5 text-left font-normal">{r.what}</th>
                  <td className="px-5 py-3.5 text-right text-muted">{r.when}</td>
                </tr>
              ))}
              <tr>
                <th scope="row" className="px-5 py-3.5 text-left font-normal">What you type, which keys, your clipboard, audio, web addresses</th>
                <td className="px-5 py-3.5 text-right font-medium">Never</td>
              </tr>
            </tbody>
          </table>
          <p className="border-t border-line bg-sunken px-5 py-3 text-[13px] text-muted">
            You can see every screenshot of you, and delete any 10-minute block of your time in your Timeline if your workspace allows it.
          </p>
        </div>
      </section>
    </article>
  );
}
