import type { Metadata } from "next";
import { requireUser } from "@/server/auth/session";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppRootLayout({ children }: { children: React.ReactNode }) {
  await requireUser("/app");
  return children;
}
