import localFont from "next/font/local";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";

/**
 * Display face: Bricolage Grotesque (variable, optical size axis).
 * Used for headlines and the wordmark only. Self-hosted so builds never
 * depend on a third-party font CDN. Licence: SIL OFL 1.1.
 */
export const display = localFont({
  src: "../fonts/BricolageGrotesque-opsz.woff2",
  variable: "--font-bricolage",
  weight: "200 800",
  display: "swap",
  preload: true,
});

export const sans = GeistSans;
export const mono = GeistMono;

export const fontVariables = `${display.variable} ${sans.variable} ${mono.variable}`;
