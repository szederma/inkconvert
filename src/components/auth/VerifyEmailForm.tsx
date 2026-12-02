"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Alert, errorFromResponse, friendlyError } from "@/components/ui/Alert";

type Phase = "waiting" | "signin" | "confirmed" | "continuing";

function MailIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden>
      <rect x="6" y="12" width="36" height="26" rx="4" stroke="currentColor" strokeWidth="2" />
      <path
        d="M8 15.5 24 26 40 15.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function VerifyEmailForm({ email: initialEmail }: { email: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(initialEmail);
  const [userId, setUserId] = useState(() => searchParams.get("userId") || "");
  const [password, setPassword] = useState("");
  const [phase, setPhase] = useState<Phase>("waiting");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const finishing = useRef(false);

  useEffect(() => {
    if (!cooldown) return;
    const t = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  useEffect(() => {
    try {
      if (initialEmail) sessionStorage.setItem("inkconvert.pendingEmail", initialEmail);
      const savedEmail = initialEmail || sessionStorage.getItem("inkconvert.pendingEmail") || "";
      if (!initialEmail && savedEmail) setEmail(savedEmail);

      const fromQuery = searchParams.get("userId") || "";
      const savedId = fromQuery || sessionStorage.getItem("inkconvert.pendingUserId") || "";
      if (fromQuery) sessionStorage.setItem("inkconvert.pendingUserId", fromQuery);
      if (savedId) setUserId(savedId);
    } catch {
      /* ignore */
    }
  }, [initialEmail, searchParams]);

  const goAuthenticated = useCallback(() => {
    if (finishing.current) return;
    finishing.current = true;
    setPhase("confirmed");
    window.setTimeout(() => {
      setPhase("continuing");
      router.replace("/onboarding");
      router.refresh();
    }, 1400);
  }, [router]);

  const checkStatus = useCallback(async () => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes("@") || finishing.current) return;
    if (phase === "signin" || phase === "confirmed" || phase === "continuing") return;

    try {
      const q = new URLSearchParams({ email: trimmed });
      if (userId) q.set("userId", userId);
      const res = await fetch(`/api/auth/confirmation-status?${q}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => ({}))) as {
        confirmed?: boolean;
        authenticated?: boolean;
      };

      if (data.authenticated) {
        goAuthenticated();
        return;
      }
      if (data.confirmed) {
        setPhase("signin");
        setInfo(null);
        setError(null);
      }
    } catch {
      /* keep waiting */
    }
  }, [email, goAuthenticated, phase, userId]);

  useEffect(() => {
    if (phase !== "waiting") return;
    void checkStatus();
    const poll = window.setInterval(() => void checkStatus(), 2000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void checkStatus();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [checkStatus, phase]);

  async function resend() {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError("Enter the email you signed up with.");
      return;
    }
    if (resending || cooldown) return;
    setResending(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch("/api/auth/resend-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed }),
      });
      if (!res.ok) {
        setError(await errorFromResponse(res, "Couldn’t send a new email."));
        return;
      }
      setInfo("A new confirmation email is on its way.");
      setCooldown(60);
    } catch (err) {
      setError(friendlyError(err, "Couldn’t send a new email."));
    } finally {
      setResending(false);
    }
  }

  async function signInHere(e?: FormEvent) {
    e?.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError("Enter the email you signed up with.");
      return;
    }
    if (!password) {
      setError("Enter the password you just created.");
      return;
    }
    if (signingIn || finishing.current) return;
    setSigningIn(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: trimmed, password }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(friendlyError(data.error, "Couldn’t sign you in. Check your password."));
        return;
      }
      goAuthenticated();
    } catch (err) {
      setError(friendlyError(err, "Couldn’t sign you in."));
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <div className={`verify-card panel w-full p-7 sm:p-9 ${phase}`} data-phase={phase}>
      <div className="verify-hero" aria-hidden>
        {phase === "waiting" || phase === "signin" ? (
          <span className={`verify-hero-icon ${phase === "signin" ? "is-ok" : "is-wait"}`}>
            <MailIcon className="h-8 w-8" />
          </span>
        ) : (
          <span className="verify-hero-icon is-ok verify-hero-success">
            <svg viewBox="0 0 48 48" className="h-9 w-9" fill="none">
              <circle className="verify-check-ring" cx="24" cy="24" r="18" stroke="currentColor" strokeWidth="2.2" />
              <path
                className="verify-check-mark"
                d="M15 24.5 21.2 30.5 33 17.5"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        )}
      </div>

      <div className="mt-5 space-y-2 text-center">
        <h1 className="font-display text-[1.9rem] leading-tight text-ink sm:text-[2.15rem]">
          {phase === "waiting" && "Confirm your email"}
          {phase === "signin" && "You’re confirmed"}
          {(phase === "confirmed" || phase === "continuing") && "All set"}
        </h1>
        <p className="mx-auto max-w-[28ch] text-[0.95rem] leading-relaxed text-ink-muted">
          {phase === "waiting" && "Open the link we sent. Any phone or computer works — this page continues automatically."}
          {phase === "signin" && "Confirmed on another device. Enter your password to continue here."}
          {(phase === "confirmed" || phase === "continuing") && "Heading into your handwriting setup…"}
        </p>
      </div>

      {email ? (
        <div className="verify-email-chip" title={email}>
          <span className="verify-email-chip-label">Sent to</span>
          <span className="verify-email-chip-value">{email}</span>
        </div>
      ) : phase === "waiting" ? (
        <label className="mt-6 block space-y-1.5 text-left text-sm">
          <span className="font-medium text-ink-muted">Email</span>
          <input
            className="field"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError(null);
            }}
          />
        </label>
      ) : null}

      {phase === "waiting" ? (
        <div className="verify-status" aria-live="polite">
          <span className="verify-status-pulse" aria-hidden />
          <span>Listening for confirmation…</span>
        </div>
      ) : null}

      {phase === "signin" ? (
        <form className="mt-6 space-y-4 text-left" onSubmit={(e) => void signInHere(e)}>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-muted">Password</span>
            <input
              className="field"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError(null);
              }}
            />
          </label>
          <button className="btn btn-primary w-full" type="submit" disabled={signingIn}>
            {signingIn ? "Signing in…" : "Continue"}
          </button>
        </form>
      ) : null}

      {error ? (
        <div className="mt-5 text-left">
          <Alert tone="error" title="Something went wrong">
            {error}
          </Alert>
        </div>
      ) : null}
      {info ? (
        <div className="mt-5 text-left">
          <Alert tone="success" title="Email sent">
            {info}
          </Alert>
        </div>
      ) : null}

      {phase === "waiting" ? (
        <div className="mt-8 space-y-3 border-t border-line pt-5 text-center">
          <button
            type="button"
            className="btn btn-secondary w-full"
            disabled={resending || cooldown > 0}
            onClick={() => void resend()}
          >
            {resending ? "Sending…" : cooldown > 0 ? `Resend in ${cooldown}s` : "Resend email"}
          </button>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-ink-faint">
            <button
              type="button"
              className="underline-offset-2 hover:text-ink-muted hover:underline"
              onClick={() => void checkStatus()}
            >
              Check again
            </button>
            <span aria-hidden>·</span>
            <Link href="/signup" className="underline-offset-2 hover:text-ink-muted hover:underline">
              Start over
            </Link>
            <span aria-hidden>·</span>
            <Link href="/login" className="underline-offset-2 hover:text-ink-muted hover:underline">
              Log in
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
