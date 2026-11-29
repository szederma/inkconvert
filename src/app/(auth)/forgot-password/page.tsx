import Link from "next/link";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export const metadata = { title: "Reset password · InkConvert" };

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-5 py-10">
      <Link href="/" className="font-display mb-10 text-xl">
        InkConvert
      </Link>
      <ForgotPasswordForm />
    </div>
  );
}
