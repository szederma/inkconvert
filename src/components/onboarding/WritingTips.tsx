"use client";

import { useEffect, useState } from "react";
import {
  BaselineIllustration,
  PairsIllustration,
  SentenceIllustration,
  VariantsIllustration,
} from "./illustrations";
import { CheckIcon } from "./icons";

const TIPS = [
  {
    Art: BaselineIllustration,
    title: "Sit on the dashed baseline",
    text: "Write the character shown above each box, resting on the line like on ruled paper.",
  },
  {
    Art: VariantsIllustration,
    title: "Three boxes, three slightly different versions",
    text: "Don’t copy yourself exactly. Small natural differences keep repeated letters from looking stamped.",
  },
  {
    Art: PairsIllustration,
    title: "Join letter pairs the way you usually do",
    text: "Pairs like “th” or “sz” go in one box, connected if that’s how you write them.",
  },
  {
    Art: SentenceIllustration,
    title: "Copy the sentences at the end naturally",
    text: "They teach your spacing, slant and rhythm. Letter shapes are taken only from the boxes.",
  },
];

/** Waits for the step's slide-in before the first tip starts writing. */
const START_MS = 320;

/** The four writing habits, demonstrated one after another. */
export function WritingTips() {
  const [run, setRun] = useState(0);
  /** Index of the tip being written; TIPS.length once all are done; -1 before start. */
  const [current, setCurrent] = useState(-1);

  useEffect(() => {
    const id = window.setTimeout(() => setCurrent((c) => Math.max(c, 0)), START_MS);
    return () => window.clearTimeout(id);
  }, [run]);

  function replay() {
    setCurrent(-1);
    setRun((r) => r + 1);
  }

  const finished = current >= TIPS.length;

  return (
    <div className="mt-7">
      <ol key={run} className="divide-y divide-line border-y border-line">
        {TIPS.map(({ Art, title, text }, i) => {
          const done = i < current;
          const active = i === current;
          const upcoming = i > current;
          return (
            <li
              key={title}
              aria-current={active ? "step" : undefined}
              className={`flex flex-col gap-4 py-5 transition-[opacity,transform] duration-400 ease-[cubic-bezier(0.25,1,0.5,1)] motion-reduce:transition-none md:flex-row md:items-center md:gap-5 lg:gap-6 ${
                upcoming ? "translate-y-1 opacity-45" : "translate-y-0 opacity-100"
              }`}
            >
              <div className="mx-auto w-full max-w-[150px] shrink-0 md:mx-0">
                <Art active={i <= current} onDone={() => setCurrent((c) => (c === i ? i + 1 : c))} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-start gap-2.5 font-semibold text-ink">
                  <span
                    aria-hidden
                    className={`mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs tabular-nums transition-[background-color,border-color,color,box-shadow] duration-300 ${
                      done
                        ? "border-accent bg-accent text-white"
                        : active
                          ? "border-accent bg-white text-accent shadow-[0_0_0_3px_var(--accent-soft)]"
                          : "border-line bg-white/60 text-ink-faint"
                    }`}
                  >
                    {done ? <CheckIcon className="h-3 w-3" animated /> : i + 1}
                  </span>
                  <span className="pt-0.5 leading-snug">{title}</span>
                </p>
                <p className="mt-1 pl-[2.125rem] text-sm leading-relaxed text-ink-muted">{text}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="mt-2 flex h-7 items-center justify-end">
        {finished && (
          <button
            type="button"
            className="fade-in rounded-[8px] px-2 py-1 text-sm font-medium text-accent hover:underline"
            onClick={replay}
          >
            Replay
          </button>
        )}
      </div>
    </div>
  );
}
