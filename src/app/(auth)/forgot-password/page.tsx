import Link from "next/link";
import { ForgotForm } from "../forms";

export const metadata = { title: "Reset your password" };

export default function ForgotPage() {
  return (
    <>
      <h1 className="font-display text-[34px] font-semibold leading-tight">Reset your password</h1>
      <p className="mb-8 mt-2 text-sm text-muted">Enter the email you sign in with and we&apos;ll send you a link.</p>
      <ForgotForm />
      <p className="mt-8 text-sm text-muted">
        Remembered it? <Link href="/login" className="font-medium text-fg underline underline-offset-4">Back to sign in</Link>
      </p>
    </>
  );
}
