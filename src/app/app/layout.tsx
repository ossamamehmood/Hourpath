import type { Metadata } from "next";
import { requireUser } from "@/server/auth/session";
import { isDbConfigured } from "@/server/db";
import { redirect } from "next/navigation";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppRootLayout({ children }: { children: React.ReactNode }) {
  if (!isDbConfigured()) redirect("/login");
  await requireUser("/app");
  return children;
}
