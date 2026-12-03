import type { MetadataRoute } from "next";

/**
 * Shared reports (/r/...) are deliberately not disallowed here: a crawler
 * that is blocked by robots.txt never sees the page's noindex, and can still
 * list the bare URL if someone posts it publicly. Allowed to fetch, crawlers
 * get "noindex, nofollow, noarchive" (header and meta tag) and drop it.
 */
export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://hourpath.vercel.app";
  return {
    rules: [{ userAgent: "*", allow: ["/", "/privacy", "/terms"], disallow: ["/app", "/api", "/invite/", "/reset-password", "/verify-email"] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
