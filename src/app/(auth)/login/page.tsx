import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth/session";
import { LoginForm } from "../forms";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  if (await getSessionUser()) redirect(typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/app");
  return (
    <>
      <h1 className="font-display text-[34px] font-semibold leading-tight">Welcome back</h1>
      <p className="mb-8 mt-2 text-sm text-muted">Sign in to pick up where your timer left off.</p>
      <LoginForm next={typeof next === "string" ? next : undefined} />
      <p className="mt-8 text-sm text-muted">
        New to HourPath?{" "}
        <Link href={`/signup${typeof next === "string" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-fg underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </>
  );
}
