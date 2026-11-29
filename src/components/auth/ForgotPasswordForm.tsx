"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Alert, friendlyError } from "@/components/ui/Alert";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const trimmed = email.trim();
    if (!trimmed) {
      setError("Enter the email you signed up with.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      });
      if (err) {
        setError(friendlyError(err.message, "Couldn’t send the reset email."));
        return;
      }
      setSent(true);
    } catch (err) {
      setError(friendlyError(err, "Couldn’t send the reset email."));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="panel mx-auto w-full max-w-md space-y-4 p-7">
        <h1 className="font-display text-3xl text-ink">Check your email</h1>
        <p className="text-sm leading-relaxed text-ink-muted">
          If an account exists for <span className="font-medium text-ink">{email.trim()}</span>, we’ve sent a link
          to choose a new password. It can take a minute to arrive; check your spam folder too.
        </p>
        <Link href="/login" className="btn btn-secondary w-full">
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="panel mx-auto w-full max-w-md space-y-4 p-7" noValidate>
      <div>
        <h1 className="font-display text-3xl text-ink">Reset your password</h1>
        <p className="mt-1 text-sm text-ink-muted">We’ll email you a link to choose a new one.</p>
      </div>
      <label className="block space-y-1.5 text-sm">
        <span className="font-medium text-ink-muted">Email</span>
        <input
          className="field"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          required
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError(null);
          }}
        />
      </label>
      <button className="btn btn-primary w-full" type="submit" disabled={busy}>
        {busy ? "Sending…" : "Send reset link"}
      </button>
      {error ? (
        <Alert tone="error" title="Email not sent">
          {error}
        </Alert>
      ) : null}
      <p className="text-center text-sm text-ink-muted">
        Remembered it?{" "}
        <Link className="font-semibold text-accent" href="/login">
          Log in
        </Link>
      </p>
    </form>
  );
}
