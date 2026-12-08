/**
 * Only same-site paths for "?next=" redirects. Browsers drop tabs and
 * newlines in URLs, so "/\t/evil.com" would otherwise leave the site.
 */
export function safeNext(next: string | undefined | null) {
  if (!next || next.length > 500 || !next.startsWith("/") || /[\u0000-\u001f\\]/.test(next)) return null;
  try {
    const url = new URL(next, "https://hourpath.invalid");
    if (url.origin !== "https://hourpath.invalid") return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}
