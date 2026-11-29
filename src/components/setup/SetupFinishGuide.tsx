"use client";

import { CheckIcon } from "@/components/onboarding/icons";

const STAGES = [
  { id: "summary", label: "Sheet learned" },
  { id: "letters", label: "Check letters" },
  { id: "preferences", label: "Pick your style" },
] as const;

export type SetupFinishId = (typeof STAGES)[number]["id"];

/** Compact progress for the guided finish after the first successful upload. */
export function SetupFinishGuide({ current }: { current: SetupFinishId }) {
  const index = STAGES.findIndex((s) => s.id === current);

  return (
    <nav aria-label="Finish setup" className="fade-in rounded-[12px] border border-line bg-white/45 px-3.5 py-3">
      <ol className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-1">
        {STAGES.map((stage, i) => {
          const done = i < index;
          const active = i === index;
          return (
            <li key={stage.id} className="flex min-w-0 flex-1 items-center gap-2">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold transition-colors ${
                  done
                    ? "border-accent bg-accent text-white"
                    : active
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-line bg-white/70 text-ink-faint"
                }`}
                aria-current={active ? "step" : undefined}
              >
                {done ? <CheckIcon className="h-3 w-3" animated /> : i + 1}
              </span>
              <span
                className={`truncate text-sm ${
                  active ? "font-semibold text-ink" : done ? "text-ink-muted" : "text-ink-faint"
                }`}
              >
                {stage.label}
              </span>
              {i < STAGES.length - 1 && (
                <span aria-hidden className="mx-1 hidden h-px flex-1 bg-line sm:block" />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
