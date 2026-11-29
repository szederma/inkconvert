"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Alert, friendlyError } from "@/components/ui/Alert";

export function ResetPasswordForm({ email }: { email: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don’t match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) {
        setError(friendlyError(err.message, "Couldn’t save your new password."));
        setBusy(false);
        return;
      }
      router.replace("/create");
      router.refresh();
    } catch (err) {
      setError(friendlyError(err, "Couldn’t save your new password."));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="panel mx-auto w-full max-w-md space-y-4 p-7" noValidate>
      <div>
        <h1 className="font-display text-3xl text-ink">Choose a new password</h1>
        <p className="mt-1 text-sm text-ink-muted">
          For <span className="font-medium text-ink">{email}</span>
        </p>
      </div>
      <label className="block space-y-1.5 text-sm">
        <span className="font-medium text-ink-muted">New password</span>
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
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="font-medium text-ink-muted">Repeat it</span>
        <input
          className="field"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={confirm}
          onChange={(e) => {
            setConfirm(e.target.value);
            if (error) setError(null);
          }}
        />
      </label>
      <button className="btn btn-primary w-full" type="submit" disabled={busy}>
        {busy ? "Saving…" : "Save and continue"}
      </button>
      {error ? (
        <Alert tone="error" title="Password not changed">
          {error}
        </Alert>
      ) : null}
    </form>
  );
}
