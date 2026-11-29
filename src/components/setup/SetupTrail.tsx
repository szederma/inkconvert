"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckIcon } from "@/components/onboarding/icons";

export const SETUP_STEPS = [
  { label: "Upload", href: "/onboarding?required=1" },
  { label: "Check letters", href: "/letters?setup=1" },
  { label: "Pick your style", href: "/preferences?setup=1" },
  { label: "Start writing", href: "/create?welcome=1" },
] as const;

/**
 * Progress for the guided finish after upload (review → preferences → create).
 * The fill line grows from the previous step on mount so moving forward reads as progress.
 */
export function SetupTrail({ current, complete = false }: { current: number; complete?: boolean }) {
  const n = SETUP_STEPS.length;
  const edge = `${100 / (2 * n)}%`;
  const target = complete ? 1 : current / (n - 1);
  const [fill, setFill] = useState(Math.max(0, (current - 1) / (n - 1)));

  useEffect(() => {
    const id = requestAnimationFrame(() => setFill(target));
    return () => cancelAnimationFrame(id);
  }, [target]);

  const phonePct = complete ? 1 : (current + 1) / n;

  return (
    <nav aria-label="Setup progress" className="panel fade-in px-4 py-4 sm:px-6 sm:py-5">
      <div className="sm:hidden">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="font-semibold text-ink">{SETUP_STEPS[current]!.label}</span>
          <span className="text-ink-faint">
            {complete ? "Setup complete" : `Step ${current + 1} of ${n}`}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-deep">
          <div
            className="progress-fill h-full w-full rounded-full bg-accent"
            style={{ transform: `scaleX(${phonePct})` }}
          />
        </div>
      </div>

      <ol className="relative hidden sm:grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        <span aria-hidden className="absolute top-4 h-px bg-line" style={{ left: edge, right: edge }} />
        <span
          aria-hidden
          className="progress-fill absolute top-4 h-px bg-accent"
          style={{ left: edge, right: edge, transform: `scaleX(${fill})` }}
        />
        {SETUP_STEPS.map((s, i) => {
          const done = i < current || (complete && i === current);
          const active = i === current && !done;
          const dot = (
            <span
              className={`relative flex h-8 w-8 items-center justify-center rounded-full border text-sm font-semibold transition-[background-color,border-color,color,box-shadow] duration-200 ${
                done
                  ? "border-accent bg-accent text-white"
                  : active
                    ? "border-accent bg-[#fbf8f2] text-accent shadow-[0_0_0_4px_var(--accent-soft)]"
                    : "border-line bg-[#fbf8f2] text-ink-faint"
              }`}
            >
              {done ? <CheckIcon className="h-4 w-4" animated /> : i + 1}
            </span>
          );
          const label = (
            <span
              className={`truncate text-xs font-medium transition-colors ${
                active ? "text-ink" : done ? "text-ink-muted" : "text-ink-faint"
              }`}
            >
              {s.label}
            </span>
          );
          return (
            <li key={s.label} className="relative flex justify-center">
              {done && i !== current ? (
                <Link
                  href={s.href}
                  className="group flex min-w-0 flex-col items-center gap-2 rounded-[10px] px-2 pb-1 outline-offset-4 [&>span:first-child]:hover:border-ink"
                >
                  {dot}
                  {label}
                </Link>
              ) : (
                <span
                  aria-current={i === current ? "step" : undefined}
                  className="flex min-w-0 flex-col items-center gap-2 px-2 pb-1"
                >
                  {dot}
                  {label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
