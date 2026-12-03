import Link from "next/link";
import { Apple, MonitorDown, Smartphone } from "lucide-react";
import { InstallPhoneButton } from "@/components/pwa/pwa";
import { DESKTOP_CHECKSUMS_URL, DESKTOP_DIRECT_PATH, DESKTOP_MAC_PATH, DESKTOP_RELEASES_URL, DESKTOP_VERSION } from "@/lib/desktop";

export const metadata = {
  title: "HourPath for Windows and Mac",
  description: "The HourPath timer next to your clock on Windows and Mac, with optional screenshots of every screen and activity levels your workspace controls.",
  alternates: { canonical: "/download" },
};

type Step = { title: string; body: React.ReactNode };

const WINDOWS_STEPS: Step[] = [
  { title: "Run the installer", body: "It installs for your Windows account only, so you don't need admin rights. It takes a few seconds." },
  {
    title: "Get past the blue warning, once",
    body: (
      <>
        Windows may say &ldquo;Windows protected your PC&rdquo; because the installer isn&apos;t code-signed yet. Click <strong className="font-medium text-fg">More info</strong>, then{" "}
        <strong className="font-medium text-fg">Run anyway</strong>.
      </>
    ),
  },
  { title: "Sign in and start the timer", body: "Approve the app in your browser with a short code, or use your email and password. HourPath then lives in the tray, next to the clock." },
];

const MAC_STEPS: Step[] = [
  { title: "Open the disk image", body: "Drag HourPath into Applications, then open it from there. It runs on Apple silicon and Intel Macs, macOS 11 or later." },
  {
    title: "Allow it once",
    body: (
      <>
        The first time, macOS says it can&apos;t check the app, because it isn&apos;t signed by Apple yet. Open <strong className="font-medium text-fg">System Settings</strong>, then{" "}
        <strong className="font-medium text-fg">Privacy &amp; Security</strong>, and click <strong className="font-medium text-fg">Open Anyway</strong> next to HourPath.
      </>
    ),
  },
  {
    title: "Turn on Screen Recording if your workspace takes screenshots",
    body: "HourPath shows a button that opens the right setting: allow HourPath under Screen & System Audio Recording, then reopen the app. Key and mouse counts need no extra permission.",
  },
];

const IOS_STEPS: Step[] = [
  { title: "Open HourPath in Safari", body: "Sign in as usual." },
  { title: "Tap Share", body: "The square with an arrow, in Safari's toolbar." },
  { title: "Add to Home Screen", body: "Then tap Add. HourPath appears next to your other apps." },
];
const ANDROID_STEPS: Step[] = [
  { title: "Open HourPath in Chrome", body: "Sign in as usual." },
  { title: "Tap Install app", body: "Chrome offers it at the bottom of the screen, or find it in the ⋮ menu." },
  { title: "Open it from your home screen", body: "Press and hold the icon for quick shortcuts." },
];

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="grid gap-6">
      {steps.map((st, i) => (
        <li key={st.title} className="grid grid-cols-[2rem_1fr] gap-x-3">
          <span className="font-display text-[20px] font-semibold tabular text-subtle" aria-hidden>{i + 1}</span>
          <div>
            <h3 className="text-[16px] font-medium">{st.title}</h3>
            <p className="mt-1 leading-relaxed text-muted">{st.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

const RECORDS: { what: string; when: string }[] = [
  { what: "Time on the timer", when: "Always, while it runs" },
  { what: "A screenshot of every screen in each interval, at a random moment", when: "Only if your workspace turns them on" },
  { what: "Activity level: a count of key presses and clicks", when: "Only if your workspace turns it on" },
  { what: "Names of the apps you use", when: "Only if your workspace turns it on" },
  { what: "Window titles, which can include web page titles", when: "Only if your workspace turns them on" },
];

export default function DownloadPage() {
  return (
    <article className="mx-auto max-w-[1180px] px-5 pb-24 pt-32 sm:px-8 md:pt-36">
      <div className="grid items-center gap-14 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div>
          <h1 className="font-display text-[clamp(2.8rem,6.5vw,5.2rem)] font-[620] leading-[0.95] tracking-[-0.05em]">HourPath for Windows and Mac</h1>
          <p className="mt-6 max-w-[34rem] text-[clamp(1.05rem,1.4vw,1.2rem)] leading-relaxed text-muted">
            The same timer, one click away next to your clock. When your workspace asks for it, the app also takes a screenshot of every screen in each 10-minute block and
            records activity levels, which a browser tab can&apos;t do reliably.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <a
              href={DESKTOP_DIRECT_PATH}
              download
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-fg px-6 text-[15px] font-medium text-bg transition hover:opacity-90 active:scale-[0.98]"
            >
              <MonitorDown className="h-4 w-4" aria-hidden />
              Download for Windows
            </a>
            <a
              href={DESKTOP_MAC_PATH}
              download
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-line-strong px-6 text-[15px] font-medium transition hover:bg-sunken active:scale-[0.98]"
            >
              <Apple className="h-4 w-4" aria-hidden />
              Download for Mac
            </a>
          </div>
          <p className="mt-5 text-[13px] text-subtle">
            Version {DESKTOP_VERSION}. Windows 10 and 11 (64-bit). macOS 11 or later, Apple silicon and Intel. Free during early access.{" "}
            <a href={DESKTOP_RELEASES_URL} className="underline underline-offset-4">Release notes</a>
            {" · "}
            <a href={DESKTOP_CHECKSUMS_URL} className="underline underline-offset-4">Checksums</a>
            {" · "}
            <Link href="/signup" className="underline underline-offset-4">Create an account</Link>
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

      <section aria-labelledby="setup" className="mt-28">
        <h2 id="setup" className="font-display text-[clamp(2rem,4vw,3rem)] font-[620] leading-[1] tracking-[-0.04em]">Set up in a couple of minutes</h2>
        <div className="mt-10 grid gap-12 md:grid-cols-2">
          <div>
            <h3 className="mb-5 flex items-center gap-2 text-[15px] font-semibold"><MonitorDown className="h-4 w-4" aria-hidden /> Windows</h3>
            <Steps steps={WINDOWS_STEPS} />
          </div>
          <div>
            <h3 className="mb-5 flex items-center gap-2 text-[15px] font-semibold"><Apple className="h-4 w-4" aria-hidden /> Mac</h3>
            <Steps steps={MAC_STEPS} />
          </div>
        </div>
        <p className="mt-10 max-w-[60ch] text-[15px] leading-relaxed text-[var(--muted)]">
          You only install once. After that, open Settings in the app and click <strong className="font-medium text-[var(--fg)]">Check for updates</strong>: a newer version downloads, installs and reopens by itself. Every update is signed, and the app refuses one that isn&apos;t.
        </p>
      </section>

      <section aria-labelledby="phone" className="mt-28 grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div>
          <h2 id="phone" className="font-display text-[clamp(2rem,4vw,3rem)] font-[620] leading-[1] tracking-[-0.04em]">On your phone</h2>
          <p className="mt-5 max-w-[40ch] leading-relaxed text-muted">
            No app store needed. Add HourPath to your home screen and it opens full screen, like any other app, with shortcuts to your timer, timesheet, timeline and invoices when you press and hold the icon.
          </p>
          <InstallPhoneButton />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-[22px] border border-line bg-raised p-6">
            <h3 className="mb-4 flex items-center gap-2 text-[15px] font-semibold"><Smartphone className="h-4 w-4" aria-hidden /> iPhone and iPad</h3>
            <Steps steps={IOS_STEPS} />
          </div>
          <div className="rounded-[22px] border border-line bg-raised p-6">
            <h3 className="mb-4 flex items-center gap-2 text-[15px] font-semibold"><Smartphone className="h-4 w-4" aria-hidden /> Android</h3>
            <Steps steps={ANDROID_STEPS} />
          </div>
          <p className="text-[13px] leading-relaxed text-muted sm:col-span-2">
            A timer started on your phone keeps running when you close the app, because it runs on HourPath, not on your phone. Screenshots and activity are recorded only by the desktop app.
          </p>
        </div>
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
            <caption className="sr-only">What the desktop app records</caption>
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
