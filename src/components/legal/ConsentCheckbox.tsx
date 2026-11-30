"use client";

import Link from "next/link";
import { LEGAL_DOCS, MIN_AGE } from "@/lib/legal/config";

/** Required agreement to the Terms and Privacy Policy. Links open in a new tab so the form keeps its input. */
export function ConsentCheckbox({
  checked,
  onChange,
  invalid = false,
  withAge = true,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  invalid?: boolean;
  withAge?: boolean;
}) {
  return (
    <div className="space-y-2">
      <label
        className={`flex cursor-pointer items-start gap-3 rounded-[10px] border px-3.5 py-3 text-sm leading-relaxed transition-colors ${
          invalid
            ? "border-danger/50 bg-[#f8eeec]"
            : checked
              ? "border-accent/30 bg-accent-soft/40"
              : "border-line bg-white/50"
        }`}
      >
        <input
          type="checkbox"
          className="mt-[0.2rem] h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent)]"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={invalid || undefined}
          required
        />
        <span className="text-ink-muted">
          {withAge ? `I am at least ${MIN_AGE} years old and ` : "I "}
          agree to the{" "}
          <Link
            href={LEGAL_DOCS.terms.href}
            target="_blank"
            className="font-semibold text-accent underline-offset-2 hover:underline"
          >
            Terms of Service
          </Link>{" "}
          and have read the{" "}
          <Link
            href={LEGAL_DOCS.privacy.href}
            target="_blank"
            className="font-semibold text-accent underline-offset-2 hover:underline"
          >
            Privacy Policy
          </Link>
          .
        </span>
      </label>
      <p className="px-1 text-xs leading-relaxed text-ink-faint">
        By continuing, you confirm you will use InkConvert only for legitimate personal or professional writing, and
        not to create signatures, forge documents, or submit generated pages as handwritten where handwriting is
        required. See{" "}
        <Link
          href={`${LEGAL_DOCS.terms.href}#acceptable-use`}
          target="_blank"
          className="font-medium text-ink-muted underline-offset-2 hover:underline"
        >
          Acceptable use
        </Link>{" "}
        in the Terms.
      </p>
    </div>
  );
}
