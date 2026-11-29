"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { Alert, friendlyError } from "@/components/ui/Alert";
import { ConsentCheckbox } from "@/components/legal/ConsentCheckbox";
import { MIN_AGE } from "@/lib/legal/config";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [consentMissing, setConsentMissing] = useState(false);

  async function attemptSignup() {
    if (loading) return;

    const trimmed = email.trim();
    if (!trimmed) {
      setError("Enter your email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (!accepted) {
      setConsentMissing(true);
      setError(`Please accept the Terms of Service and Privacy Policy and confirm you are at least ${MIN_AGE}.`);
      return;
    }

    setLoading(true);
    setError(null);

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);

    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        signal: controller.signal,
        body: JSON.stringify({
          email: trimmed,
          password,
          acceptTerms: accepted,
          origin: window.location.origin,
        }),
      });

      let data: { error?: string; session?: boolean } = {};
      const text = await res.text();
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        setError("The server returned an unexpected response. Refresh and try again.");
        return;
      }

      if (!res.ok) {
        setError(friendlyError(data.error, "Could not create your account."));
        return;
      }

      // Email confirmation is required: continue to the code / link page.
      router.push(`/verify-email?email=${encodeURIComponent(trimmed)}`);
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("Signup timed out. Check your connection and try again.");
      } else {
        setError(friendlyError(err));
      }
    } finally {
      window.clearTimeout(timeout);
      setLoading(false);
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    e.stopPropagation();
    void attemptSignup();
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-5 py-10">
      <Link href="/" className="mb-10 font-display text-xl">
        InkConvert
      </Link>
      <form onSubmit={onSubmit} className="panel mx-auto w-full max-w-md space-y-4 p-7" noValidate>
        <div>
          <h1 className="font-display text-3xl text-ink">Create account</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Email and password. Your handwriting stays on your account.
          </p>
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
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium text-ink-muted">Password</span>
          <input
            className="field"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError(null);
            }}
          />
          <span className="text-xs text-ink-faint">At least 8 characters.</span>
        </label>
        <ConsentCheckbox
          checked={accepted}
          invalid={consentMissing && !accepted}
          onChange={(next) => {
            setAccepted(next);
            if (next) {
              setConsentMissing(false);
              if (error) setError(null);
            }
          }}
        />
        <button
          className="btn btn-primary w-full"
          type="button"
          disabled={loading}
          onClick={() => void attemptSignup()}
        >
          {loading ? "Creating…" : "Create account"}
        </button>
        {error ? (
          <Alert tone="error" title="Couldn’t create account">
            {error}
          </Alert>
        ) : null}
        <p className="text-center text-sm text-ink-muted">
          Already registered?{" "}
          <Link className="font-semibold text-accent" href="/login">
            Log in
          </Link>
        </p>
      </form>
    </div>
  );
}
