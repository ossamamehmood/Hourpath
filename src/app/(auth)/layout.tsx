import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { AuthArt } from "./auth-art";
import { isDbConfigured } from "@/server/db";
import { SetupNotice } from "@/components/setup-notice";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <main id="main" className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/" className="w-fit rounded-md" aria-label="HourPath home">
          <Logo className="text-[15px]" />
        </Link>
        <div className="flex flex-1 items-center">
          <div className="mx-auto w-full max-w-[380px] py-12">{isDbConfigured() ? children : <SetupNotice />}</div>
        </div>
        <p className="text-xs text-subtle">
          <Link href="/privacy" className="hover:text-fg">Privacy</Link> · <Link href="/terms" className="hover:text-fg">Terms</Link>
        </p>
      </main>
      <AuthArt />
    </div>
  );
}
