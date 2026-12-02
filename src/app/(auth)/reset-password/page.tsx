import Link from "next/link";
import { ResetForm } from "../forms";

export const metadata = { title: "Choose a new password" };

export default async function ResetPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  if (typeof token !== "string" || !token) {
    return (
      <>
        <h1 className="font-display text-[34px] font-semibold leading-tight">Link missing</h1>
        <p className="mt-2 text-sm text-muted">
          This page needs the link from your reset email. <Link href="/forgot-password" className="text-fg underline">Request a new one</Link>.
        </p>
      </>
    );
  }
  return (
    <>
      <h1 className="font-display text-[34px] font-semibold leading-tight">Choose a new password</h1>
      <p className="mb-8 mt-2 text-sm text-muted">You&apos;ll be signed out on other devices once it&apos;s saved.</p>
      <ResetForm token={token} />
    </>
  );
}
