import Link from "next/link";
import { Alert } from "@/components/ui/Alert";
import { SIGNUPS_CLOSED_MESSAGE, SIGNUPS_ENABLED } from "@/lib/auth/registration";
import { SignupForm } from "./SignupForm";

export default function SignupPage() {
  if (!SIGNUPS_ENABLED) {
    return (
      <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-5 py-10">
        <Link href="/" className="mb-10 font-display text-xl">
          InkConvert
        </Link>
        <div className="panel mx-auto w-full max-w-md space-y-5 p-7">
          <div>
            <h1 className="font-display text-3xl text-ink">Private preview</h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{SIGNUPS_CLOSED_MESSAGE}</p>
          </div>
          <Alert tone="info" title="Registration closed">
            New signups are temporarily disabled while we finish private testing.
          </Alert>
          <Link className="btn btn-primary w-full" href="/login">
            Log in with an existing account
          </Link>
          <p className="text-center text-sm text-ink-muted">
            <Link className="font-semibold text-accent" href="/">
              Back to home
            </Link>
          </p>
        </div>
      </div>
    );
  }

  return <SignupForm />;
}
