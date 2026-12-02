import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { VerifyEmailForm } from "@/components/auth/VerifyEmailForm";

export const metadata = { title: "Confirm email · InkConvert" };

function VerifyFallback() {
  return (
    <div className="panel mx-auto w-full space-y-3 p-7 sm:p-8">
      <h1 className="font-display text-3xl text-ink">Confirm your email</h1>
      <p className="text-sm text-ink-muted">Loading…</p>
    </div>
  );
}

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const params = await searchParams;
  const email = typeof params.email === "string" ? params.email.trim() : "";

  return (
    <AuthShell showAside={false}>
      <Suspense fallback={<VerifyFallback />}>
        <VerifyEmailForm email={email} />
      </Suspense>
    </AuthShell>
  );
}
