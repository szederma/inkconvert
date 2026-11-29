"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { coverageStats } from "@/lib/enrollment/languages";
import { Alert } from "@/components/ui/Alert";
import type { UploadResult } from "./UploadPanel";
import { AlertIcon, ArrowRightIcon, CheckIcon, UploadIcon } from "./icons";

type Stats = ReturnType<typeof coverageStats>;

/** Animates a number from `from` to `to` once (ease-out-quart). */
function useCountUp(from: number, to: number, ms = 900): number {
  const [v, setV] = useState(from);
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setV(to));
      return () => cancelAnimationFrame(id);
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const eased = 1 - (1 - k) ** 4;
      setV(from + (to - from) * eased);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [from, to, ms]);
  return v;
}

type Issue = {
  id: string;
  title: string;
  detail: string;
  tone: "warning" | "info";
};

function classifyWarnings(warnings: string[]): { issues: string[]; notes: string[]; penNote: string | null } {
  const issues: string[] = [];
  const notes: string[] = [];
  let penNote: string | null = null;

  for (const w of warnings) {
    const lower = w.toLowerCase();
    if (lower.startsWith("detected ")) {
      penNote = w;
      continue;
    }
    if (
      lower.includes("no ink") ||
      lower.includes("none landed") ||
      lower.includes("empty") ||
      lower.includes("couldn’t be read") ||
      lower.includes("couldn't be read") ||
      lower.includes("unclear spacing") ||
      lower.includes("wrong") ||
      lower.includes("mismatched") ||
      lower.includes("already uploaded") ||
      lower.includes("no new letter")
    ) {
      issues.push(w);
      continue;
    }
    notes.push(w);
  }

  return { issues, notes, penNote };
}

function CharChips({
  chars,
  tone,
  limit = 64,
}: {
  chars: string[];
  tone: "ok" | "warn";
  limit?: number;
}) {
  const shown = chars.slice(0, limit);
  const more = chars.length - shown.length;
  const chip =
    tone === "ok"
      ? "border-ok/35 bg-[#eef5f0] text-ink"
      : "border-[#c4a35a]/45 bg-white text-ink shadow-[0_1px_0_rgba(28,26,23,0.04)]";

  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {shown.map((c, i) => (
        <span
          key={`${c}-${i}`}
          className={`pop-in inline-flex h-10 min-w-10 items-center justify-center rounded-[9px] border px-2 text-base font-semibold ${chip}`}
          style={{ animationDelay: `${Math.min(i, 24) * 14}ms` }}
        >
          {c}
        </span>
      ))}
      {more > 0 && (
        <span
          className={`inline-flex h-10 items-center px-2 text-sm font-medium ${
            tone === "ok" ? "text-ok" : "text-[#6b5420]"
          }`}
        >
          +{more} more
        </span>
      )}
    </div>
  );
}

function StatusRow({
  label,
  value,
  state,
}: {
  label: string;
  value: React.ReactNode;
  state: "ok" | "warn" | "fail";
}) {
  const dot = state === "ok" ? "bg-ok" : state === "warn" ? "bg-[#c4a35a]" : "bg-danger";
  const labelColor =
    state === "ok" ? "text-ink-muted" : state === "warn" ? "text-[#6b5420]" : "text-danger";
  return (
    <div
      className={`flex flex-col gap-1 rounded-[10px] border px-3.5 py-3 md:flex-row md:items-baseline md:gap-6 ${
        state === "ok"
          ? "border-line bg-white/40"
          : state === "warn"
            ? "border-[#c4a35a]/35 bg-[#f7f1e3]/70"
            : "border-danger/30 bg-[#f8eeec]/80"
      }`}
    >
      <dt className={`flex shrink-0 items-center gap-2 text-sm font-medium md:w-40 lg:w-44 ${labelColor}`}>
        <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden />
        {label}
      </dt>
      <dd className="min-w-0 text-sm leading-relaxed text-ink">{value}</dd>
    </div>
  );
}

export function ResultsStep({
  result,
  stats,
  prevPct,
  ready,
  onUploadMore,
  onReviewLetters,
}: {
  result: UploadResult | null;
  stats: Stats;
  prevPct: number;
  ready: boolean;
  onUploadMore: () => void;
  onReviewLetters?: () => void;
}) {
  const pct = useCountUp(prevPct, stats.pctRequired);
  const remaining = Math.max(0, Math.ceil(stats.requiredTotal * 0.9) - stats.requiredHave);
  const spacingLearned = result?.metrics?.wordSpacing != null || result?.metrics?.letterSpacing != null;
  const learnedChars = result?.addedChars ?? [];
  const missing =
    result?.missingRequired?.length ? result.missingRequired : stats.missingRequired;
  const classified = useMemo(
    () => classifyWarnings(result?.warnings ?? []),
    [result?.warnings],
  );

  const setupIssues = useMemo(() => {
    if (!result) return [] as Issue[];
    const list: Issue[] = [];

    if (result.glyphsAdded === 0) {
      list.push({
        id: "no-samples",
        title: "No letter samples saved from this upload",
        detail:
          "InkConvert couldn’t place strokes inside the letter boxes. Use the exact sheet you downloaded and write inside the white boxes, then export as .goodnotes again.",
        tone: "warning",
      });
    }

    if (!result.penApplied) {
      list.push({
        id: "pen",
        title: "Pen and ink weren’t detected",
        detail: "Not enough clear strokes to match a pen. You can pick pen type, tip size and colour in Style.",
        tone: "info",
      });
    }

    if (!spacingLearned) {
      list.push({
        id: "spacing",
        title:
          result.sentencesFilled > 0
            ? "Spacing couldn’t be read from the sentence lines"
            : "Sentence lines were empty — spacing not learned",
        detail:
          result.sentencesFilled > 0
            ? "Write on the dashed baseline with natural gaps between words. Letter boxes still count."
            : "Copy the sentences at the end of the sheet in your normal handwriting so letter and word spacing can be learned.",
        tone: "warning",
      });
    }

    for (const [i, text] of classified.issues.entries()) {
      const lower = text.toLowerCase();
      if (result.glyphsAdded === 0 && (lower.includes("none landed") || lower.includes("no ink") || lower.includes("no new letter"))) {
        continue;
      }
      if (!spacingLearned && (lower.includes("sentence") || lower.includes("spacing"))) continue;
      list.push({
        id: `warn-${i}`,
        title: "Something didn’t set up cleanly",
        detail: text,
        tone: "warning",
      });
    }

    return list;
  }, [result, spacingLearned, classified.issues]);

  const hasProblems = setupIssues.length > 0 || (!ready && missing.length > 0);

  return (
    <div className="space-y-6 sm:space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
        <span
          className={`pop-in flex h-12 w-12 shrink-0 items-center justify-center rounded-full sm:h-14 sm:w-14 ${
            ready && !hasProblems
              ? "bg-ok text-white"
              : hasProblems
                ? "bg-[#f7f1e3] text-[#6b5420]"
                : "bg-accent-soft text-accent"
          }`}
        >
          {ready && !hasProblems ? (
            <CheckIcon className="h-7 w-7" animated />
          ) : hasProblems ? (
            <AlertIcon className="h-6 w-6" />
          ) : (
            <UploadIcon className="h-6 w-6" />
          )}
        </span>
        <div className="min-w-0">
          <h2
            className="font-display text-[1.5rem] leading-tight text-ink outline-none sm:text-2xl md:text-3xl"
            tabIndex={-1}
            data-step-heading
          >
            {ready
              ? hasProblems
                ? "Upload read — a few parts need a look"
                : "Upload read — your handwriting is learned"
              : result
                ? hasProblems
                  ? "Upload read — some parts need attention"
                  : "Upload read — samples saved"
                : "Keep going"}
          </h2>
          <p className="mt-1 max-w-xl leading-relaxed text-ink-muted">
            {ready
              ? "Here’s exactly what this file taught InkConvert. Review it, then check your letters."
              : `${remaining} more letter${remaining === 1 ? "" : "s"} before you can start writing. Nothing already saved is lost.`}
          </p>
        </div>
      </div>

      <div>
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-ink">Overall progress</p>
            <p className="text-xs text-ink-faint">
              {stats.requiredHave} of {stats.requiredTotal} required · {stats.allHave} of {stats.allTotal} in total
            </p>
          </div>
          <p className={`font-display text-4xl tabular-nums ${ready ? "text-ok" : "text-accent"}`}>
            {Math.round(pct)}%
          </p>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-paper-deep">
          <div
            className={`h-full w-full origin-left rounded-full ${ready ? "bg-ok" : "bg-accent"}`}
            style={{ transform: `scaleX(${pct / 100})` }}
          />
        </div>
      </div>

      {result && (
        <section
          className={`rounded-[12px] border p-4 sm:p-5 ${
            learnedChars.length
              ? "border-ok/30 bg-[#eef5f0]/70"
              : "border-danger/25 bg-[#f8eeec]/70"
          }`}
          aria-labelledby="learned-heading"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3
                id="learned-heading"
                className={`flex items-center gap-2 font-semibold ${learnedChars.length ? "text-ok" : "text-danger"}`}
              >
                {learnedChars.length ? (
                  <CheckIcon className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertIcon className="h-4 w-4 shrink-0" />
                )}
                {learnedChars.length ? "Learned from this upload" : "Nothing new learned from this upload"}
              </h3>
              <p className={`mt-1 text-sm leading-relaxed ${learnedChars.length ? "text-ok/90" : "text-danger/90"}`}>
                {learnedChars.length
                  ? `${result.glyphsAdded} sample${result.glyphsAdded === 1 ? "" : "s"} across ${learnedChars.length} letter${learnedChars.length === 1 ? "" : "s"}.`
                  : "Write inside the white boxes on the InkConvert sheet, export as .goodnotes, and try again."}
              </p>
            </div>
            {learnedChars.length > 0 && (
              <span className="rounded-full bg-ok/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-ok">
                {learnedChars.length} letters
              </span>
            )}
          </div>
          {learnedChars.length > 0 && <CharChips chars={learnedChars} tone="ok" />}
        </section>
      )}

      {result && (
        <dl className="space-y-2">
          <StatusRow
            label="Pen and ink"
            state={result.penApplied ? "ok" : "warn"}
            value={
              result.penApplied ? (
                <>
                  {result.penApplied}{" "}
                  <span className="font-normal text-ink-muted">· you’ll confirm this in Style</span>
                </>
              ) : (
                "Not detected — choose these in Style"
              )
            }
          />
          <StatusRow
            label="Spacing and slant"
            state={spacingLearned ? "ok" : "warn"}
            value={
              spacingLearned
                ? `Learned from ${result.sentencesFilled} sentence line${result.sentencesFilled === 1 ? "" : "s"}`
                : result.sentencesFilled > 0
                  ? "Sentence ink found, but spacing wasn’t clear enough"
                  : "Sentence lines empty — defaults will be used until you fill them"
            }
          />
        </dl>
      )}

      {setupIssues.length > 0 && (
        <div className="space-y-2.5" role="status" aria-live="polite">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6b5420]">
            Went wrong / needs attention · {setupIssues.length}
          </p>
          {setupIssues.map((issue) => (
            <Alert key={issue.id} tone={issue.tone} title={issue.title}>
              {issue.detail}
            </Alert>
          ))}
        </div>
      )}

      {!ready && missing.length > 0 && (
        <section
          className="rounded-[12px] border border-[#c4a35a]/40 bg-[#f7f1e3]/55 p-4 sm:p-5"
          aria-labelledby="missing-letters-heading"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 id="missing-letters-heading" className="flex items-center gap-2 font-semibold text-[#6b5420]">
                <AlertIcon className="h-4 w-4 shrink-0" />
                Still missing
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-[#6b5420]/90">
                {missing.length} required letter{missing.length === 1 ? "" : "s"} left before you can write. Fill these
                boxes and upload again.
              </p>
            </div>
            <span className="rounded-full bg-[#6b5420]/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-[#6b5420]">
              {missing.length} left
            </span>
          </div>
          <CharChips chars={missing} tone="warn" />
          <p className="mt-3 text-xs leading-relaxed text-[#6b5420]/85">
            Tip: download a short sheet with only the missing letters from Handwriting, or keep filling your full setup
            sheet.
          </p>
        </section>
      )}

      {classified.penNote && (
        <Alert tone="success" title="Pen matched from your ink">
          {classified.penNote.replace(/^Detected\s+/i, "")}
        </Alert>
      )}

      {classified.notes.length > 0 && (
        <details className="group rounded-[10px] border border-line bg-white/40 px-4 py-3">
          <summary className="cursor-pointer list-none text-sm font-medium text-ink-muted marker:hidden">
            <span className="inline-flex items-center gap-2">
              <span className="transition-transform duration-200 group-open:rotate-90" aria-hidden>
                ›
              </span>
              Other notes from this upload ({classified.notes.length})
            </span>
          </summary>
          <ul className="mt-2 space-y-1.5 pl-5 text-sm leading-relaxed text-ink-muted">
            {classified.notes.map((w) => (
              <li key={w} className="list-disc">
                {w}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:flex-wrap sm:items-center">
        {ready ? (
          <>
            <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={onReviewLetters}>
              Check my letters <ArrowRightIcon />
            </button>
            <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onUploadMore}>
              Upload more samples
            </button>
            <Link href="/create" className="btn w-full text-sm text-ink-muted hover:text-ink sm:ml-auto sm:w-auto">
              Skip to writing
            </Link>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={onUploadMore}>
              <UploadIcon /> Upload again
            </button>
            <Link href="/letters" className="btn btn-secondary w-full sm:w-auto">
              Sheet for missing letters
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
