"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon } from "@/components/onboarding/icons";

/** Shown once on Create when the guided setup finishes. */
export function SetupWelcome() {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  if (!open) return null;

  function dismiss() {
    setOpen(false);
    router.replace("/create", { scroll: false });
  }

  return (
    <div className="mb-6">
      <div className="panel page-rise flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:gap-5 sm:p-6">
        <span className="pop-in flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ok text-white">
          <CheckIcon className="h-5 w-5" animated />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl text-ink sm:text-2xl">You’re all set</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">
            Type or paste your text below and watch it turn into your handwriting. When it looks right, download
            it for GoodNotes. Handwriting and Style in the menu let you fix a letter or change the pen any time.
          </p>
        </div>
        <button type="button" className="btn btn-secondary w-full shrink-0 sm:w-auto" onClick={dismiss}>
          Got it
        </button>
      </div>
    </div>
  );
}
