"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { Alert, errorFromResponse, friendlyError } from "@/components/ui/Alert";

const OTP_LEN = 8;

export function VerifyEmailForm({ email: initialEmail }: { email: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [digits, setDigits] = useState<string[]>(() => Array.from({ length: OTP_LEN }, () => ""));
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (!cooldown) return;
    const t = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  useEffect(() => {
    if (initialEmail) return;
    const first = inputs.current[0];
    // Focus the email field when we don't already know the address.
    document.getElementById("verify-email")?.focus();
    void first;
  }, [initialEmail]);

  function setDigit(index: number, raw: string) {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }
    // Paste or autofill of the whole code into one box.
    if (clean.length > 1) {
      const chars = clean.slice(0, OTP_LEN).split("");
      const next = Array.from({ length: OTP_LEN }, (_, i) => chars[i] ?? "");
      setDigits(next);
      inputs.current[Math.min(chars.length, OTP_LEN) - 1]?.focus();
      if (chars.length === OTP_LEN) void submitCode(email, chars.join(""));
      return;
    }
    const next = digits.map((d, i) => (i === index ? clean : d));
    setDigits(next);
    if (index < OTP_LEN - 1) inputs.current[index + 1]?.focus();
    if (next.every(Boolean)) void submitCode(email, next.join(""));
  }

  async function submitCode(addr: string, token: string) {
    const trimmed = addr.trim().toLowerCase();
    const code = token.replace(/\D/g, "");
    if (!trimmed) {
      setError("Enter the email you signed up with.");
      return;
    }
    if (code.length !== OTP_LEN) {
      setError(`Enter the ${OTP_LEN}-digit code from your email.`);
      return;
    }
    if (verifying) return;
    setVerifying(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: trimmed, token: code }),
      });
      if (!res.ok) {
        setError(await errorFromResponse(res, "That code didn’t work."));
        return;
      }
      router.replace("/onboarding");
      router.refresh();
    } catch (err) {
      setError(friendlyError(err, "Couldn’t verify that code."));
    } finally {
      setVerifying(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void submitCode(email, digits.join(""));
  }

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
        body: JSON.stringify({ email: trimmed, origin: window.location.origin }),
      });
      if (!res.ok) {
        setError(await errorFromResponse(res, "Couldn’t send a new email."));
        return;
      }
      setInfo("A new email is on its way. Check your inbox and spam folder.");
      setCooldown(60);
    } catch (err) {
      setError(friendlyError(err, "Couldn’t send a new email."));
    } finally {
      setResending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="panel mx-auto w-full max-w-md space-y-5 p-7" noValidate>
      <div>
        <h1 className="font-display text-3xl text-ink">Check your email</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          We sent a confirmation to{" "}
          {email ? <span className="font-semibold text-ink">{email}</span> : "your inbox"}. Open the link, or enter
          the {OTP_LEN}-digit code if your email shows one.
        </p>
      </div>

      <label className="block space-y-1.5 text-sm">
        <span className="font-medium text-ink-muted">Email</span>
        <input
          id="verify-email"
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

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-ink-muted">Confirmation code</legend>
        <div className="flex justify-between gap-1.5 sm:gap-2" role="group" aria-label={`${OTP_LEN}-digit code`}>
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => {
                inputs.current[i] = el;
              }}
              className="field h-12 w-full min-w-0 px-0 text-center font-mono text-lg tabular-nums sm:h-14 sm:text-xl"
              inputMode="numeric"
              autoComplete={i === 0 ? "one-time-code" : "off"}
              maxLength={i === 0 ? OTP_LEN : 1}
              aria-label={`Digit ${i + 1}`}
              value={d}
              onChange={(e) => setDigit(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Backspace" && !digits[i] && i > 0) {
                  inputs.current[i - 1]?.focus();
                }
              }}
              onFocus={(e) => e.target.select()}
            />
          ))}
        </div>
      </fieldset>

      <button className="btn btn-primary w-full" type="submit" disabled={verifying}>
        {verifying ? "Confirming…" : "Confirm email"}
      </button>

      <div className="flex flex-col items-center gap-2 text-sm text-ink-muted">
        <button
          type="button"
          className="font-semibold text-accent disabled:text-ink-faint"
          disabled={resending || cooldown > 0}
          onClick={() => void resend()}
        >
          {resending ? "Sending…" : cooldown > 0 ? `Resend in ${cooldown}s` : "Resend email"}
        </button>
        <p>
          Wrong address?{" "}
          <Link href="/signup" className="font-semibold text-accent">
            Create account again
          </Link>
        </p>
      </div>

      {error ? (
        <Alert tone="error" title="Couldn’t confirm">
          {error}
        </Alert>
      ) : null}
      {info ? (
        <Alert tone="success" title="Email sent">
          {info}
        </Alert>
      ) : null}
    </form>
  );
}
