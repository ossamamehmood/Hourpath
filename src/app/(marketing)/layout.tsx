import Link from "next/link";
import { MarketingNav } from "@/components/marketing/nav";
import { SmoothScroll } from "@/components/marketing/smooth-scroll";
import { Logo } from "@/components/brand/logo";
import { DESKTOP_DIRECT_PATH } from "@/lib/desktop";

const YEAR = 2026;

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SmoothScroll />
      <MarketingNav signedIn={false} />
      <main id="main">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto grid max-w-[1280px] gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr_1fr] md:pl-[104px]">
          <div>
            <Logo className="text-[15px]" />
            <p className="mt-4 max-w-xs text-[14px] leading-relaxed text-muted">Time tracking for agencies and studios that bill by the hour and care how they get there.</p>
          </div>
          <nav aria-label="Product" className="grid content-start gap-2.5 text-[14px]">
            <p className="font-medium">Product</p>
            <Link href="/#day" className="text-muted hover:text-fg">How it works</Link>
            <Link href="/#clients" className="text-muted hover:text-fg">Client reports</Link>
            <Link href="/#pricing" className="text-muted hover:text-fg">Pricing</Link>
            <Link href="/#faq" className="text-muted hover:text-fg">FAQ</Link>
            <a href={DESKTOP_DIRECT_PATH} download className="text-muted hover:text-fg">Download for Windows</a>
            <Link href="/download" className="text-muted hover:text-fg">Windows app setup</Link>
          </nav>
          <nav aria-label="Account" className="grid content-start gap-2.5 text-[14px]">
            <p className="font-medium">Account</p>
            <Link href="/signup" className="text-muted hover:text-fg">Create an account</Link>
            <Link href="/login" className="text-muted hover:text-fg">Log in</Link>
            <Link href="/forgot-password" className="text-muted hover:text-fg">Reset password</Link>
          </nav>
          <nav aria-label="Legal" className="grid content-start gap-2.5 text-[14px]">
            <p className="font-medium">Trust</p>
            <Link href="/privacy" className="text-muted hover:text-fg">Privacy policy</Link>
            <Link href="/terms" className="text-muted hover:text-fg">Terms of service</Link>
            <Link href="/#trust" className="text-muted hover:text-fg">What we track</Link>
          </nav>
        </div>
        <div className="mx-auto flex max-w-[1280px] flex-wrap justify-between gap-2 px-5 pb-10 text-[12.5px] text-subtle sm:px-8 md:pl-[104px]">
          <span>© {YEAR} HourPath. Early access.</span>
          <span>Built for agencies, studios and remote teams.</span>
        </div>
      </footer>
    </>
  );
}
