import { z } from "zod";
import { ROLES } from "./roles";

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email("Enter a valid email address.");

export const password = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(200, "That password is too long.")
  .refine((v) => !/^(.)\1+$/.test(v), "Choose a less predictable password.");

export const personName = z.string().trim().min(1, "Enter your name.").max(80);

export const timezone = z
  .string()
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Unknown time zone.");

export const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/, "Use 3 to 48 lowercase letters, numbers or dashes.")
  .refine((s) => !RESERVED_SLUGS.has(s), "That URL is reserved.");

export const RESERVED_SLUGS = new Set([
  "app", "api", "admin", "new", "onboarding", "settings", "account", "login", "signup", "logout", "invite",
  "r", "help", "support", "billing", "www", "static", "assets",
]);

export const uuid = z.string().uuid();
export const optionalUuid = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(z.string().uuid().optional());

export const role = z.enum(ROLES);

export const moneyCents = z
  .union([z.string(), z.number()])
  .optional()
  .transform((v, ctx) => {
    if (v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/[, ]/g, ""));
    if (!Number.isFinite(n) || n < 0 || n > 1_000_000) {
      ctx.addIssue({ code: "custom", message: "Enter an amount between 0 and 1,000,000." });
      return z.NEVER;
    }
    return Math.round(n * 100);
  });

export const hoursToMinutes = z
  .union([z.string(), z.number()])
  .optional()
  .transform((v, ctx) => {
    if (v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n) || n <= 0 || n > 100_000) {
      ctx.addIssue({ code: "custom", message: "Enter hours greater than 0." });
      return z.NEVER;
    }
    return Math.round(n * 60);
  });

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.");

/** Collect the first message per field for form display. */
export function fieldErrors(error: z.ZodError) {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
