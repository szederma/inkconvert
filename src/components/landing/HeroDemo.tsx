"use client";

import { useState, type CSSProperties } from "react";
import { Reveal } from "./Reveal";
import {
  BLOOM_MS,
  InkBloomLine,
  TYPE_MS,
  TypedMorphLine,
  cue,
  sequence,
} from "./Hand";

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

/** Hero: typed note soft-dissolves into generated handwriting on the same page. */
export function HeroDemo() {
  const [run, setRun] = useState(0);
  const typed = sequence(LINES, 420, TYPE_MS, 110);
  // Hold the finished typed note so the morph reads as a deliberate conversion.
  const morphAt = typed.end + 900;
  const bloom = sequence(LINES, morphAt + 220, BLOOM_MS, 90);
  const doneAt = bloom.end + 320;

  return (
    <div className="relative w-full">
      <Reveal key={run} threshold={0.15} className="relative">
        <div className="rise relative ml-auto w-full max-w-[34rem] sm:w-[94%]">
          <div
            className="hero-glow pointer-events-none absolute -inset-10 -z-10 rounded-[40%]"
            style={cue(morphAt)}
            aria-hidden
          />

          <div className="rounded-[30px] bg-[#23211d] p-[9px] shadow-[0_40px_80px_-40px_rgba(28,26,23,0.55)]">
            <div className="relative overflow-hidden rounded-[22px] bg-[#fbf9f3]">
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

              <div className="relative">
                <div
                  className="paper-ruled relative pb-[3.4rem] pl-[3.1rem] pr-5 pt-[2.4rem]"
                  style={{ "--rule": "2.45rem" } as CSSProperties}
                  aria-label={LINES.join(" ")}
                  role="img"
                >
                  <div className="ink-sweep" style={cue(morphAt)} aria-hidden />
                  <div className="ink-spark" style={cue(morphAt + 80)} aria-hidden />

                  {LINES.map((line, i) => (
                    <div
                      key={line}
                      className={`relative flex h-[2.45rem] items-end ${i === 3 ? "pl-10" : ""}`}
                    >
                      <TypedMorphLine
                        text={line}
                        typeDelay={typed.delays[i]}
                        dissolveDelay={morphAt + i * 70}
                        className="type-morph-face absolute bottom-[0.48rem] left-0 origin-left"
                      />
                      <InkBloomLine
                        text={line}
                        delay={bloom.delays[i]}
                        msPerChar={BLOOM_MS}
                        className="font-hand relative translate-y-[0.34em] text-[1.45rem] text-[#1f3f7a] sm:text-[1.6rem]"
                      />
                    </div>
                  ))}
                </div>

                <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 h-8 w-[min(100%,22rem)] -translate-x-1/2">
                  <span
                    className="hero-status"
                    style={{ "--d": "140ms", "--out": `${morphAt - 80}ms` } as CSSProperties}
                  >
                    Typing your note
                  </span>
                  <span
                    className="hero-status"
                    style={{ "--d": `${morphAt - 60}ms`, "--out": `${doneAt - 60}ms` } as CSSProperties}
                  >
                    Converting to your hand
                  </span>
                  <span className="hero-status hero-status-done" style={cue(doneAt)}>
                    Your ink · editable in GoodNotes
                  </span>
                </div>
              </div>
            </div>
          </div>

          <p
            className="cue mt-5 text-center text-xs font-medium text-ink-faint"
            style={cue(260)}
          >
            Typed text becomes your handwriting — not a font, not a photo
          </p>
        </div>
      </Reveal>

      <button
        type="button"
        onClick={() => setRun((r) => r + 1)}
        className="mt-5 ml-auto flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium text-ink-faint transition-colors hover:text-ink"
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
          <path d="M3 8 A5 5 0 1 0 5 4 M3 2.5 V5.5 H6" />
        </svg>
        Replay
      </button>
    </div>
  );
}
