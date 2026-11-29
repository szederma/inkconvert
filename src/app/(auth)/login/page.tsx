import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/components/LoginForm";

export const metadata = { title: "Log in · InkConvert" };

export default function LoginPage() {
  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-5 py-10">
      <Link href="/" className="font-display mb-10 text-xl">
        InkConvert
      </Link>
      <Suspense
        fallback={
          <div className="panel mx-auto w-full max-w-md space-y-4 p-7">
            <h1 className="font-display text-3xl text-ink">Log in</h1>
            <p className="text-sm text-ink-muted">Loading…</p>
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  );
}
