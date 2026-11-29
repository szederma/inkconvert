import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export const metadata = { title: "New password · InkConvert" };

export default async function ResetPasswordPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/forgot-password");

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-5 py-10">
      <Link href="/" className="font-display mb-10 text-xl">
        InkConvert
      </Link>
      <ResetPasswordForm email={user.email ?? "your account"} />
    </div>
  );
}
