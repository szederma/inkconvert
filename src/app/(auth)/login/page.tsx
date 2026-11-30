import { Suspense } from "react";
import { LoginForm } from "@/components/LoginForm";
import { AuthShell } from "@/components/auth/AuthShell";

export const metadata = { title: "Log in · InkConvert" };

export default function LoginPage() {
  return (
    <AuthShell>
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
    </AuthShell>
  );
}
