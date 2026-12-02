"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { Alert, friendlyError } from "@/components/ui/Alert";
import { ConsentCheckbox } from "@/components/legal/ConsentCheckbox";
import { MIN_AGE } from "@/lib/legal/config";
import { INVITE_REQUIRED_MESSAGE } from "@/lib/auth/registration";
import { normalizeInviteCode } from "@/lib/auth/invites";
import { isAccountSignupError, isInviteSignupError } from "@/lib/auth/signupErrors";

type Step = 1 | 2 | 3;

const STEPS: { id: Step; label: string }[] = [
  { id: 1, label: "Invite" },
  { id: 2, label: "Account" },
  { id: 3, label: "Finish" },
];

function passwordHint(password: string) {
  if (!password) return "At least 8 characters.";
  if (password.length < 8) return `${8 - password.length} more character${password.length === 7 ? "" : "s"} needed.`;
  if (password.length < 12) return "Good. Longer is even safer.";
  return "Strong password.";
}

export function SignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const formId = useId();

  const [step, setStep] = useState<Step>(1);
  const [inviteCode, setInviteCode] = useState("");
  const [inviteVerified, setInviteVerified] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [consentMissing, setConsentMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkingInvite, setCheckingInvite] = useState(false);
  const [loading, setLoading] = useState(false);
  const [prefillsChecked, setPrefillsChecked] = useState(false);

  const inviteRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const autoChecked = useRef(false);

  const confirmMismatch =
    confirmPassword.length > 0 && password.length > 0 && password !== confirmPassword;
  const passwordReady = password.length >= 8 && password === confirmPassword;

  useEffect(() => {
    const fromQuery = searchParams.get("code") || searchParams.get("invite");
    if (fromQuery) setInviteCode(normalizeInviteCode(fromQuery));
    setPrefillsChecked(true);
  }, [searchParams]);

  useEffect(() => {
    if (!prefillsChecked || autoChecked.current) return;
    const code = normalizeInviteCode(inviteCode);
    if (!code) return;
    autoChecked.current = true;
    void verifyInvite(code, { silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot prefill verify
  }, [prefillsChecked, inviteCode]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (step === 1) inviteRef.current?.focus();
      if (step === 2) emailRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(t);
  }, [step]);

  function clearError() {
    if (error) setError(null);
  }

  async function verifyInvite(raw = inviteCode, opts?: { silent?: boolean }) {
    const code = normalizeInviteCode(raw);
    if (!code) {
      if (!opts?.silent) setError(INVITE_REQUIRED_MESSAGE);
      return false;
    }

    setCheckingInvite(true);
    if (!opts?.silent) setError(null);

    try {
      const res = await fetch("/api/auth/invite/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ code }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; code?: string };
      if (!res.ok || !data.ok) {
        setInviteVerified(false);
        if (!opts?.silent) setError(friendlyError(data.error, INVITE_REQUIRED_MESSAGE));
        return false;
      }
      setInviteCode(data.code || code);
      setInviteVerified(true);
      setStep(2);
      return true;
    } catch (err) {
      setInviteVerified(false);
      if (!opts?.silent) setError(friendlyError(err, "Couldn’t check that invite code."));
      return false;
    } finally {
      setCheckingInvite(false);
    }
  }

  function goAccountNext() {
    const trimmed = email.trim();
    if (!trimmed) {
      setError("Enter your email address.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (!confirmPassword) {
      setError("Confirm your password.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords don’t match. Re-enter them carefully.");
      return;
    }
    setError(null);
    setStep(3);
  }

  async function attemptSignup() {
    if (loading) return;

    const trimmed = email.trim();
    const code = normalizeInviteCode(inviteCode);
    if (!inviteVerified || !code) {
      setError(INVITE_REQUIRED_MESSAGE);
      setStep(1);
      return;
    }
    if (!trimmed || password.length < 8 || password !== confirmPassword) {
      setError("Check your email and password, then try again.");
      setStep(2);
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
          confirmPassword,
          inviteCode: code,
          acceptTerms: accepted,
          origin: window.location.origin,
        }),
      });

      let data: { error?: string; code?: string; userId?: string } = {};
      const text = await res.text();
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        setError("The server returned an unexpected response. Refresh and try again.");
        return;
      }

      if (!res.ok) {
        const message = friendlyError(data.error, "Could not create your account.");
        setError(message);

        if (isInviteSignupError(data.code)) {
          setInviteVerified(false);
          setStep(1);
        } else if (isAccountSignupError(data.code) || data.code === "terms_required") {
          // Email taken / password issues belong on the account step; terms stay on finish.
          setStep(data.code === "terms_required" ? 3 : 2);
        } else if (/already exists|already registered|logging in/i.test(message)) {
          setStep(2);
        } else if (/invite/i.test(message)) {
          setInviteVerified(false);
          setStep(1);
        }
        return;
      }

      try {
        sessionStorage.setItem("inkconvert.pendingEmail", trimmed);
        if (data.userId) sessionStorage.setItem("inkconvert.pendingUserId", data.userId);
      } catch {
        /* ignore */
      }
      const q = new URLSearchParams({ email: trimmed });
      if (data.userId) q.set("userId", data.userId);
      router.push(`/verify-email?${q.toString()}`);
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
    if (step === 1) void verifyInvite();
    else if (step === 2) goAccountNext();
    else void attemptSignup();
  }

  function goBack() {
    setError(null);
    if (step === 2) setStep(1);
    if (step === 3) setStep(2);
  }

  return (
    <form
      id={formId}
      onSubmit={onSubmit}
      className="signup-flow panel mx-auto w-full max-w-md overflow-hidden p-0"
      noValidate
    >
      <div className="border-b border-line px-6 pb-5 pt-6 sm:px-7 sm:pt-7">
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          Create account
        </p>
        <h1 className="mt-2 font-display text-[1.85rem] leading-tight text-ink sm:text-[2.05rem]">
          {step === 1 && "Enter your invite"}
          {step === 2 && "Set up your login"}
          {step === 3 && "Almost there"}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          {step === 1 && "InkConvert is invite-only. Paste the code you were given to continue."}
          {step === 2 && "Choose the email and password you’ll use to sign in."}
          {step === 3 && "Confirm the details, agree to the terms, and you’re in."}
        </p>

        <ol className="signup-steps mt-5" aria-label="Signup progress">
          {STEPS.map((item) => {
            const done = step > item.id;
            const current = step === item.id;
            return (
              <li
                key={item.id}
                className={`signup-step ${done ? "is-done" : ""} ${current ? "is-current" : ""}`}
                aria-current={current ? "step" : undefined}
              >
                <span className="signup-step-dot" aria-hidden>
                  {done ? (
                    <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : (
                    item.id
                  )}
                </span>
                <span className="signup-step-label">{item.label}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="space-y-4 px-6 py-5 sm:px-7 sm:py-6" key={step}>
        {step === 1 ? (
          <div className="signup-step-pane space-y-4">
            <label className="block space-y-1.5 text-sm">
              <span className="font-medium text-ink-muted">Invite code</span>
              <input
                ref={inviteRef}
                className="field font-mono text-[1.05rem] tracking-[0.14em] uppercase"
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                required
                value={inviteCode}
                placeholder="INK-••••-••••"
                onChange={(e) => {
                  setInviteCode(normalizeInviteCode(e.target.value));
                  setInviteVerified(false);
                  clearError();
                }}
              />
            </label>
            {inviteVerified ? (
              <p className="signup-invite-ok">
                Invite verified. Continue to set your email and password.
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-ink-faint">
                Codes look like <span className="font-mono tracking-wide">INK-7K3M-9Q2P</span>. Ask whoever invited you if you don’t have one.
              </p>
            )}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="signup-step-pane space-y-4">
            <div className="rounded-[10px] border border-line bg-white/45 px-3.5 py-2.5 text-sm text-ink-muted">
              Invite <span className="font-mono tracking-wide text-ink">{inviteCode}</span> accepted
            </div>
            <label className="block space-y-1.5 text-sm">
              <span className="font-medium text-ink-muted">Email</span>
              <input
                ref={emailRef}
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
                  clearError();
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
                  clearError();
                }}
              />
              <span className="text-xs text-ink-faint">{passwordHint(password)}</span>
            </label>
            <label className="block space-y-1.5 text-sm">
              <span className="font-medium text-ink-muted">Confirm password</span>
              <input
                className={`field ${confirmMismatch ? "field-invalid" : ""}`}
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                aria-invalid={confirmMismatch || undefined}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  clearError();
                }}
              />
              {confirmMismatch ? (
                <span className="text-xs text-danger">Passwords don’t match yet.</span>
              ) : passwordReady ? (
                <span className="text-xs text-[var(--ok)]">Passwords match.</span>
              ) : (
                <span className="text-xs text-ink-faint">Re-enter the same password.</span>
              )}
            </label>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="signup-step-pane space-y-4">
            <dl className="space-y-3 rounded-[12px] border border-line bg-white/45 px-4 py-3.5 text-sm">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-ink-faint">Invite</dt>
                <dd className="font-mono tracking-wide text-ink">{inviteCode}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-ink-faint">Email</dt>
                <dd className="break-all text-right font-medium text-ink">{email.trim()}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-ink-faint">Password</dt>
                <dd className="text-ink">Saved securely · {password.length} characters</dd>
              </div>
            </dl>
            <ConsentCheckbox
              checked={accepted}
              invalid={consentMissing && !accepted}
              onChange={(next) => {
                setAccepted(next);
                if (next) {
                  setConsentMissing(false);
                  clearError();
                }
              }}
            />
          </div>
        ) : null}

        {error ? (
          <Alert tone="error" title={step === 3 ? "Couldn’t create account" : "Check this step"}>
            {error}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-2.5 pt-1 sm:flex-row-reverse sm:items-center">
          <button
            className="btn btn-primary w-full sm:w-auto sm:min-w-[9.5rem]"
            type="submit"
            disabled={checkingInvite || loading}
          >
            {step === 1 && (checkingInvite ? "Checking…" : "Continue")}
            {step === 2 && "Continue"}
            {step === 3 && (loading ? "Creating…" : "Create account")}
          </button>
          {step > 1 ? (
            <button
              type="button"
              className="btn btn-secondary w-full sm:w-auto"
              onClick={goBack}
              disabled={loading}
            >
              Back
            </button>
          ) : null}
        </div>
      </div>

      <div className="border-t border-line px-6 py-4 text-center text-sm text-ink-muted sm:px-7">
        Already registered?{" "}
        <Link className="font-semibold text-accent" href="/login">
          Log in
        </Link>
      </div>
    </form>
  );
}
