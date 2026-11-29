"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, errorFromResponse, friendlyError } from "@/components/ui/Alert";
import { SignOutButton } from "@/components/SignOutButton";
import { ConsentCheckbox } from "./ConsentCheckbox";

export function AcceptTermsForm({
  next,
  withAge,
  versions,
}: {
  next: string;
  withAge: boolean;
  versions: Record<string, string>;
}) {
  const [accepted, setAccepted] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    if (busy) return;
    if (!accepted) {
      setInvalid(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/legal/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ accept: true, versions }),
      });
      if (!res.ok) {
        setError(await errorFromResponse(res, "Couldn’t save your acceptance."));
        setBusy(false);
        return;
      }
      window.location.assign(next);
    } catch (err) {
      setError(friendlyError(err, "Couldn’t save your acceptance."));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <ConsentCheckbox
        checked={accepted}
        withAge={withAge}
        invalid={invalid && !accepted}
        onChange={(v) => {
          setAccepted(v);
          if (v) setInvalid(false);
        }}
      />
      <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={() => void accept()}>
        {busy ? "Saving…" : "Accept and continue"}
      </button>
      {error ? (
        <Alert tone="error" title="Not saved">
          {error}
        </Alert>
      ) : null}
      <p className="text-center text-sm leading-relaxed text-ink-faint">
        Don’t agree? You can{" "}
        <SignOutButton
          label="sign out"
          className="!rounded-none !px-0 !py-0 font-semibold text-ink-muted underline-offset-2 hover:!bg-transparent hover:underline"
        />{" "}
        or download your data and delete your account in{" "}
        <Link href="/account" className="font-semibold text-ink-muted underline-offset-2 hover:underline">
          Account
        </Link>
        .
      </p>
    </div>
  );
}
