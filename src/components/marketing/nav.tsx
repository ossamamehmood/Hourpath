"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { ThemeSwitch } from "@/components/theme";
import { cn } from "@/lib/cn";

const LINKS = [
  ["#day", "How it works"],
  ["#clients", "Client reports"],
  ["#trust", "Privacy"],
  ["#pricing", "Pricing"],
  ["#faq", "FAQ"],
] as const;

export function MarketingNav({ signedIn }: { signedIn: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-300",
        scrolled || open ? "border-b border-line bg-[color-mix(in_oklab,var(--bg)_82%,transparent)] backdrop-blur-xl" : "border-b border-transparent",
      )}
    >
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-[1280px] items-center gap-8 px-5 sm:px-8">
        <Link href="/" aria-label="HourPath home" className="rounded-md">
          <Logo className="text-[15px]" />
        </Link>
        <ul className="hidden items-center gap-6 text-[14px] text-muted lg:flex">
          {LINKS.map(([href, label]) => (
            <li key={href}>
              <a href={href} className="transition-colors hover:text-fg">{label}</a>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-2">
          <ThemeSwitch />
          {signedIn ? (
            <Link href="/app" className="inline-flex h-9 items-center rounded-[10px] bg-fg px-4 text-[14px] font-medium text-bg transition hover:opacity-90">
              Open app
            </Link>
          ) : (
            <>
              <Link href="/login" className="hidden h-9 items-center rounded-[10px] px-3 text-[14px] text-muted transition hover:text-fg sm:inline-flex">
                Log in
              </Link>
              <Link href="/signup" className="inline-flex h-9 items-center rounded-[10px] bg-fg px-4 text-[14px] font-medium text-bg transition hover:opacity-90">
                Start free
              </Link>
            </>
          )}
          <button onClick={() => setOpen((o) => !o)} className="grid h-9 w-9 place-items-center rounded-md lg:hidden" aria-expanded={open} aria-label={open ? "Close menu" : "Open menu"}>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </nav>
      {open && (
        <ul className="grid gap-1 border-t border-line px-5 pb-5 pt-3 lg:hidden">
          {LINKS.map(([href, label]) => (
            <li key={href}>
              <a href={href} onClick={() => setOpen(false)} className="block rounded-lg px-2 py-2.5 text-[15px] hover:bg-sunken">{label}</a>
            </li>
          ))}
          {!signedIn && (
            <li>
              <Link href="/login" className="block rounded-lg px-2 py-2.5 text-[15px] hover:bg-sunken">Log in</Link>
            </li>
          )}
        </ul>
      )}
    </header>
  );
}
