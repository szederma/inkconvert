"use client";

import { useState, type CSSProperties } from "react";
import { Reveal } from "./Reveal";
import { HandLine, TYPE_MS, TypedLine, WRITE_MS, cue, sequence } from "./Hand";

const LINES = ["Dear Anna,", "thanks again for yesterday,", "it was lovely to catch up.", "See you on Friday!"];

function ToolIcon({ d, active = false }: { d: string; active?: boolean }) {
  return (
    <span
      className={`grid h-6 w-6 place-items-center rounded-md ${active ? "bg-accent-soft text-accent" : "text-ink-faint"}`}
      aria-hidden
    >
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} />
      </svg>
    </span>
  );
}

/** Hero: a note is typed, then written out by hand on a GoodNotes page. Replayable. */
export function HeroDemo() {
  const [run, setRun] = useState(0);
  const typed = sequence(LINES, 500, TYPE_MS, 140);
  const written = sequence(LINES, typed.end + 650, WRITE_MS, 240);

  return (
    <div className="relative w-full">
      <Reveal key={run} threshold={0.15} className="relative pt-[6.75rem]">
        <div
          className="cue absolute left-0 top-0 z-10 w-[min(17.5rem,78%)] rounded-[14px] border border-line bg-[#fffdf9] p-4 shadow-[0_18px_40px_-24px_rgba(28,26,23,0.45)] sm:-left-6"
          style={cue(150)}
        >
          <p className="mb-2 flex items-center justify-between text-[0.7rem] font-semibold text-ink-faint">
            <span>You type</span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden />
              Saved
            </span>
          </p>
          <div className="text-[0.92rem] leading-[1.55] text-ink">
            {LINES.map((line, i) => (
              <div key={line}>
                <TypedLine text={line} delay={typed.delays[i]} />
              </div>
            ))}
          </div>
        </div>

        <div className="rise ml-auto w-[94%] rounded-[30px] bg-[#23211d] p-[9px] shadow-[0_40px_80px_-40px_rgba(28,26,23,0.55)] sm:w-[90%]">
          <div className="overflow-hidden rounded-[22px] bg-[#fbf9f3]">
            <div className="flex items-center justify-between border-b border-line/70 bg-[#f6f3ec] px-4 py-2">
              <div className="flex items-center gap-1">
                <ToolIcon active d="M3 13 L4 9.5 L11 2.5 L13.5 5 L6.5 12 Z M9.5 4 L12 6.5" />
                <ToolIcon d="M5 13 H13 M3.5 10 L9 4.5 L12.5 8 L8.5 12 H5.5 Z" />
                <ToolIcon d="M8 3 C12 3 14 5 14 7 C14 9.5 11 11 8 11 C5 11 2 9.5 2 7 C2 5 4 3 8 3 M5 11 C4.5 12.5 5.5 14 7 13.5" />
              </div>
              <span className="text-[0.7rem] font-medium text-ink-muted">Note to Anna</span>
              <span className="flex gap-1" aria-hidden>
                <span className="h-3 w-3 rounded-full bg-[#1f478e]" />
                <span className="h-3 w-3 rounded-full bg-[#1e1b1b]/80" />
                <span className="h-3 w-3 rounded-full bg-[#731f2e]/80" />
              </span>
            </div>
            <div
              className="paper-ruled font-hand pb-[2.4rem] pl-[3.1rem] pr-4 pt-[2.4rem] text-[1.45rem] text-[#1f3f7a] sm:text-[1.6rem]"
              style={{ "--rule": "2.4rem" } as CSSProperties}
              aria-label={LINES.join(" ")}
              role="img"
            >
              {LINES.map((line, i) => (
                <div key={line} className={`flex h-[2.4rem] items-end ${i === 3 ? "pl-10" : ""}`}>
                  <HandLine text={line} delay={written.delays[i]} msPerChar={WRITE_MS} className="translate-y-[0.32em]" />
                </div>
              ))}
            </div>
          </div>
        </div>

        <p
          className="cue absolute -bottom-4 right-5 rounded-full border border-line bg-[#fffdf9] px-3.5 py-1.5 text-xs font-semibold text-ink shadow-[0_12px_30px_-18px_rgba(28,26,23,0.5)]"
          style={cue(written.end + 250)}
        >
          Real ink: erase it, lasso it, recolour it
        </p>
      </Reveal>
      <button
        type="button"
        onClick={() => setRun((r) => r + 1)}
        className="mt-8 ml-auto flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium text-ink-faint transition-colors hover:text-ink"
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
          <path d="M3 8 A5 5 0 1 0 5 4 M3 2.5 V5.5 H6" />
        </svg>
        Replay
      </button>
    </div>
  );
}
