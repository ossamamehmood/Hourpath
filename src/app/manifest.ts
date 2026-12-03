import type { MetadataRoute } from "next";

/** Installs HourPath on a phone or desktop: home-screen icon, full screen, quick shortcuts. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: "HourPath",
    short_name: "HourPath",
    description: "Project time tracking for agencies and studios.",
    start_url: "/app?source=homescreen",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone"],
    orientation: "any",
    background_color: "#0b0c0a",
    theme_color: "#0b0c0a",
    categories: ["productivity", "business"],
    icons: [
      { src: "/brand/app-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/brand/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/brand/app-icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [
      { name: "Timer", short_name: "Timer", description: "Start or stop your timer", url: "/app/go/time", icons: [{ src: "/brand/shortcut-timer.png", sizes: "96x96", type: "image/png" }] },
      { name: "Timesheet", short_name: "Timesheet", description: "Your week", url: "/app/go/timesheets", icons: [{ src: "/brand/shortcut-timesheet.png", sizes: "96x96", type: "image/png" }] },
      { name: "Timeline", short_name: "Timeline", description: "Your day in 10-minute slots", url: "/app/go/timeline", icons: [{ src: "/brand/shortcut-timeline.png", sizes: "96x96", type: "image/png" }] },
      { name: "Invoices", short_name: "Invoices", description: "What's billed and what's owed", url: "/app/go/invoices", icons: [{ src: "/brand/shortcut-invoices.png", sizes: "96x96", type: "image/png" }] },
    ],
  };
}
