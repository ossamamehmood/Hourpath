import "server-only";

/**
 * Request-time clock for server components. Server components render once per
 * request, so reading the clock here is deterministic for that response.
 */
export function serverNow() {
  return Date.now();
}

export function daysFromNow(days: number) {
  return new Date(Date.now() + days * 864e5);
}
