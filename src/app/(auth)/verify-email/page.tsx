import Link from "next/link";
import { VerifyEmailForm } from "@/components/auth/VerifyEmailForm";

export const metadata = { title: "Confirm email · InkConvert" };

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const params = await searchParams;
  const email = typeof params.email === "string" ? params.email.trim() : "";

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-5 py-10">
      <Link href="/" className="mb-10 font-display text-xl">
        InkConvert
      </Link>
      <VerifyEmailForm email={email} />
    </div>
  );
}
