import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HourPath",
    short_name: "HourPath",
    description: "Project time tracking for agencies and studios.",
    start_url: "/app",
    display: "standalone",
    background_color: "#f5f5f0",
    theme_color: "#0b0c0a",
    icons: [
      { src: "/brand/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/app-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/app-icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
