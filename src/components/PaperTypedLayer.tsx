"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { PaperId } from "@/lib/ink/types";
import {
  charDrift,
  inkishTextWidth,
  layoutTypedPaperLines,
  typedFontSize,
} from "@/lib/ink/layout/typedPaper";

type Phase = "draft" | "hold" | "dissolve" | "hidden";

/** Live typing cadence — crisp pops, barely staggered. */
const LIVE_MS = 5;
const DELAY_CAP_MS = 160;

function staggerMs(index: number, msPer: number, cap = DELAY_CAP_MS) {
  const raw = index * msPer;
  if (raw <= cap) return raw;
  return Math.round(cap + (raw - cap) * 0.12);
}

/**
 * Typed text on real paper slots. Committed handwriting stays visible underneath;
 * only not-yet-generated characters are painted, on the same ruled baselines ink uses.
 */
export function PaperTypedLayer({
  text,
  paperId,
  inkHex = "#2a2722",
  phase,
  play = true,
  pageHeightPx,
  visibleStart = 0,
  visibleEnd,
  className = "",
}: {
  text: string;
  paperId: PaperId;
  inkHex?: string;
  phase: Phase;
  play?: boolean;
  pageHeightPx?: number;
  visibleStart?: number;
  visibleEnd?: number;
  className?: string;
}) {
  const normalized = useMemo(
    () => text.normalize("NFC").replace(/\r\n?/g, "\n"),
    [text],
  );
  const { lines, paper, fontSize: bodyFontSize } = useMemo(
    () => layoutTypedPaperLines(text, paperId),
    [text, paperId],
  );

  const end = visibleEnd ?? normalized.length;
  /** Absolute index: characters below this are already shown (no re-bloom). */
  const [settledAbs, setSettledAbs] = useState(() => Math.max(visibleStart, 0));
  const visibleStartRef = useRef(visibleStart);

  useEffect(() => {
    if (visibleStart > visibleStartRef.current) {
      setSettledAbs((s) => Math.max(s, visibleStart));
    }
    visibleStartRef.current = visibleStart;
  }, [visibleStart]);

  useEffect(() => {
    if (phase !== "draft") {
      setSettledAbs(Math.max(end, visibleStart, normalized.length));
      return;
    }
    if (normalized.length < settledAbs) {
      setSettledAbs(Math.max(visibleStart, normalized.length));
      return;
    }
    const newly = Math.max(0, normalized.length - settledAbs);
    if (!newly) return;
    const t = window.setTimeout(
      () => setSettledAbs(normalized.length),
      staggerMs(newly, LIVE_MS) + 160,
    );
    return () => window.clearTimeout(t);
  }, [normalized, phase, settledAbs, end, visibleStart]);

  if (phase === "hidden" || !normalized.trim()) return null;
  if (end <= visibleStart) return null;

  const settledAt = phase === "draft" ? Math.max(settledAbs, visibleStart) : end;
  const leftPct = (paper.marginLeft / paper.width) * 100;
  const widthPct = ((paper.width - paper.marginLeft - paper.marginRight) / paper.width) * 100;
  const color = phase === "draft" ? "#2c2924" : inkHex;

  return (
    <div
      className={`paper-typed-layer pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      data-phase={phase}
      data-play={play ? "" : undefined}
      aria-hidden
      style={pageHeightPx ? undefined : ({ containerType: "size" } as CSSProperties)}
    >
      {lines.map((line, li) => {
        const lineEnd = line.startIndex + line.text.length;
        if (lineEnd <= visibleStart || line.startIndex >= end) return null;

        const relStart = Math.max(0, visibleStart - line.startIndex);
        const relEnd = Math.min(line.text.length, end - line.startIndex);
        if (relEnd <= relStart) return null;

        const prefixOnLine = line.text.slice(0, relStart);
        const visibleText = line.text.slice(relStart, relEnd);
        const prefixWidth = inkishTextWidth(prefixOnLine, paper.pitch);
        const gap = prefixOnLine.length > 0 ? paper.pitch * 0.08 : 0;
        const offsetPct = ((prefixWidth + gap) / paper.width) * 100;

        const fontSize = line.heading ? typedFontSize(paper.pitch, true) : bodyFontSize;
        const cssFont =
          pageHeightPx && pageHeightPx > 0
            ? `${(fontSize / paper.height) * pageHeightPx}px`
            : `${(fontSize / paper.height) * 100}%`;

        // Sit the CSS alphabetic baseline on the same ruled line handwriting uses.
        const baselinePct = (line.y / paper.height) * 100;

        const visibleChars = [...visibleText];
        const utf16Offsets: number[] = [];
        {
          let u = 0;
          for (const ch of visibleText) {
            utf16Offsets.push(u);
            u += ch.length;
          }
        }

        return (
          <p
            key={`row-${li}-${line.startIndex}`}
            className="paper-typed-line absolute m-0 overflow-visible whitespace-nowrap"
            style={{
              left: `${leftPct + offsetPct}%`,
              top: `${baselinePct}%`,
              // ~0.8em from top of em-box to alphabetic baseline for Latin UI fonts.
              transform: "translateY(-0.8em)",
              maxWidth: `${Math.max(0, widthPct - offsetPct)}%`,
              fontSize: pageHeightPx ? cssFont : `${(fontSize / paper.height) * 100}cqh`,
              lineHeight: 1,
              color,
              fontWeight: line.heading ? 600 : 400,
              letterSpacing: "0.02em",
              fontFamily:
                'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
            }}
          >
            {visibleChars.map((ch, vi) => {
              const globalIndex = line.startIndex + relStart + (utf16Offsets[vi] ?? vi);
              const isNewDraft = phase === "draft" && globalIndex >= settledAt;
              const className = isNewDraft ? "paper-typed-ch-in" : "paper-typed-ch-draft";
              const delay = isNewDraft ? staggerMs(Math.max(0, globalIndex - settledAt), LIVE_MS) : 0;
              const r = charDrift(globalIndex + li * 17);

              return (
                <span
                  key={`ch-${globalIndex}`}
                  className={className}
                  style={
                    {
                      "--d": `${delay}ms`,
                      "--rx": `${((r - 0.5) * 1.1).toFixed(2)}deg`,
                      "--dy": `${((r - 0.5) * 0.02).toFixed(3)}em`,
                    } as CSSProperties
                  }
                >
                  {ch === " " ? "\u00A0" : ch}
                </span>
              );
            })}
          </p>
        );
      })}
    </div>
  );
}
