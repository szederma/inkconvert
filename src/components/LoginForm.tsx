"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import { Alert, friendlyError } from "@/components/ui/Alert";
import { safeNextPath } from "@/lib/auth/paths";

export function LoginForm() {
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get("next"));
  const authError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const bannerError =
    error ??
    (authError === "auth"
      ? "That sign-in link expired or was invalid. Please log in again."
      : authError === "session"
        ? "We could not keep you signed in. Check your email and password, then try again."
        : null);

  async function attemptLogin() {
    if (loading) return;

    const trimmed = email.trim();
    if (!trimmed) {
      setError("Enter your email address.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }

    setLoading(true);
    setError(null);

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        signal: controller.signal,
        body: JSON.stringify({ email: trimmed, password }),
      });

      let data: { error?: string; ok?: boolean } = {};
      const text = await res.text();
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        setError("The server returned an unexpected response. Refresh and try again.");
        return;
      }

      if (!res.ok) {
        setError(
          friendlyError(
            data.error,
            "That email and password don’t match an account. Check for typos, or create an account if you’re new.",
          ),
        );
        return;
      }

      const me = await fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" });
      if (!me.ok) {
        setError(
          "Signed in on the server, but this browser did not keep the session. On your phone, open the app with your computer Wi-Fi address (not localhost), then try again.",
        );
        return;
      }

      window.location.assign(nextPath);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("Login timed out. Check your connection and try again.");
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
    void attemptLogin();
  }

  return (
    <form onSubmit={onSubmit} className="panel mx-auto w-full max-w-md space-y-4 p-7" noValidate>
      <div>
        <h1 className="font-display text-3xl text-ink">Log in</h1>
        <p className="mt-1 text-sm text-ink-muted">Welcome back to InkConvert.</p>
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
      <div className="space-y-1.5 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <label className="font-medium text-ink-muted" htmlFor="login-password">
            Password
          </label>
          <Link className="text-xs font-medium text-accent hover:underline" href="/forgot-password">
            Forgot password?
          </Link>
        </div>
        <input
          id="login-password"
          className="field"
          type="password"
          autoComplete="current-password"
          required
          minLength={6}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (error) setError(null);
          }}
        />
      </div>

      <button
        className="btn btn-primary w-full"
        type="button"
        disabled={loading}
        onClick={() => void attemptLogin()}
      >
        {loading ? "Signing in…" : "Log in"}
      </button>
      {bannerError ? (
        <Alert tone="error" title="Could not sign you in">
          {bannerError}
          {/confirm your email/i.test(bannerError) ? (
            <p className="mt-2">
              <Link
                className="font-semibold text-accent underline-offset-2 hover:underline"
                href={`/verify-email${email.trim() ? `?email=${encodeURIComponent(email.trim())}` : ""}`}
              >
                Enter confirmation code
              </Link>
            </p>
          ) : null}
        </Alert>
      ) : null}
      {loading ? (
        <p className="text-center text-xs text-ink-faint">Checking your account…</p>
      ) : (
        <p className="text-center text-sm text-ink-muted">
          No account?{" "}
          <Link className="font-semibold text-accent" href="/signup">
            Create one
          </Link>
        </p>
      )}
    </form>
  );
}
