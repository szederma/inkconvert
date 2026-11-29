"use client";

import { CheckIcon } from "./icons";

export type StepDef = { label: string };

/**
 * Wizard progress. Compact bar + label on phones/tablets; numbered track on larger screens.
 * Steps already reached can be revisited; later ones stay locked.
 */
export function Stepper({
  steps,
  current,
  maxReached,
  complete = false,
  onSelect,
}: {
  steps: StepDef[];
  current: number;
  maxReached: number;
  /** Whole flow finished: the last step shows as done too. */
  complete?: boolean;
  onSelect: (index: number) => void;
}) {
  const n = steps.length;
  const edge = `${100 / (2 * n)}%`;

  return (
    <nav aria-label="Setup progress">
      {/* Compact until lg so iPad portrait keeps a clean bar instead of cramped 5-step labels. */}
      <div className="lg:hidden">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="min-w-0 truncate font-semibold text-ink">{steps[current]!.label}</span>
          <span className="shrink-0 tabular-nums text-ink-faint">
            Step {current + 1} of {n}
          </span>
        </div>
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-paper-deep">
          <div
            className="progress-fill h-full w-full origin-left rounded-full bg-accent"
            style={{ transform: `scaleX(${(current + 1) / n})` }}
          />
        </div>
      </div>

      <ol className="relative hidden lg:grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        <span aria-hidden className="absolute top-4 h-px bg-line" style={{ left: edge, right: edge }} />
        <span
          aria-hidden
          className="progress-fill absolute top-4 h-px origin-left bg-accent"
          style={{ left: edge, right: edge, transform: `scaleX(${current / Math.max(1, n - 1)})` }}
        />
        {steps.map((s, i) => {
          const done = i < current || (complete && i === current);
          const active = i === current && !done;
          const reachable = i <= maxReached && i !== current;
          return (
            <li key={s.label} className="relative flex justify-center">
              <button
                type="button"
                disabled={!reachable}
                onClick={() => onSelect(i)}
                aria-current={i === current ? "step" : undefined}
                className="group flex min-w-0 flex-col items-center gap-2 rounded-[10px] px-1.5 pb-1 outline-offset-4 touch-manipulation disabled:cursor-default xl:px-2"
              >
                <span
                  className={`relative flex h-8 w-8 items-center justify-center rounded-full border text-sm font-semibold transition-[background-color,border-color,color,box-shadow] duration-200 ${
                    done
                      ? "border-accent bg-accent text-white"
                      : active
                        ? "border-accent bg-[#fbf8f2] text-accent shadow-[0_0_0_4px_var(--accent-soft)]"
                        : "border-line bg-[#fbf8f2] text-ink-faint"
                  } ${reachable ? "group-hover:border-ink" : ""}`}
                >
                  {done ? <CheckIcon className="h-4 w-4" animated /> : i + 1}
                </span>
                <span
                  className={`max-w-full truncate text-center text-xs font-medium transition-colors ${
                    active ? "text-ink" : done ? "text-ink-muted" : "text-ink-faint"
                  }`}
                >
                  {s.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
