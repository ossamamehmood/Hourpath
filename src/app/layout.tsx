import { PwaRegister } from "@/components/pwa/pwa";
import type { Metadata, Viewport } from "next";
import { fontVariables } from "./fonts";
import { themeScript } from "@/components/theme";
import { ToastProvider } from "@/components/ui/toast";
import { MotionProvider } from "@/components/motion-provider";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://hourpath.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "HourPath: project time tracking for agencies and studios",
    template: "%s · HourPath",
  },
  description:
    "HourPath tracks time across clients, projects and people, then shows exactly where every hour went. Live timers, timesheets, budgets and client-ready reports.",
  applicationName: "HourPath",
  keywords: ["time tracking", "agency time tracking", "timesheets", "billable hours", "project budgets", "client reports"],
  openGraph: {
    type: "website",
    siteName: "HourPath",
    url: siteUrl,
    title: "HourPath: see the path every hour takes",
    description: "Project time tracking for agencies, studios and remote teams.",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "HourPath: Every hour has a path." }],
  },
  twitter: { card: "summary_large_image", title: "HourPath", description: "Project time tracking for agencies, studios and remote teams.", images: ["/og.png"] },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "HourPath", statusBarStyle: "black" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f0" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0c0a" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fontVariables} antialiased`} data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">
        <a href="#main" className="sr-only z-[200] rounded-md bg-fg px-3 py-2 text-bg focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
          Skip to content
        </a>
        <PwaRegister />
        <MotionProvider>
          <ToastProvider>{children}</ToastProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
