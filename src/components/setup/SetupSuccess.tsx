"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { CheckIcon, ArrowRightIcon } from "@/components/onboarding/icons";
import type { CreatePreferences } from "@/lib/ink/preferences";
import { DEFAULT_PAPER, PAPERS, type PaperId } from "@/lib/ink/types";

const BLOOM_MS = 1480;

function readDpr() {
  return window.devicePixelRatio || 1;
}

function subscribeDpr(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/** Recrop the inline SVG to the real ink bbox so the phrase sits dead-center. */
function centerInkSvg(svg: SVGSVGElement, pitch: number): number | null {
  try {
    const bb = svg.getBBox();
    if (!(bb.width > 1) || !(bb.height > 1)) return null;
    const padX = Math.max(bb.width * 0.1, pitch * 0.18);
    const padY = Math.max(bb.height * 0.16, pitch * 0.14);
    const w = bb.width + padX * 2;
    const h = bb.height + padY * 2;
    svg.setAttribute(
      "viewBox",
      `${(bb.x - padX).toFixed(2)} ${(bb.y - padY).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`,
    );
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    return w;
  } catch {
    return null;
  }
}

export function SetupSuccess({
  preferences,
  handSvg = "",
  onContinue,
}: {
  preferences: CreatePreferences;
  /** Preloaded ink-only success sample — empty when glyphs are missing or fetch failed. */
  handSvg?: string;
  onContinue: () => void;
}) {
  const showHand = Boolean(handSvg.trim());
  const paperId = (preferences.paperId in PAPERS ? preferences.paperId : DEFAULT_PAPER) as PaperId;
  const paper = PAPERS[paperId];

  const inkRef = useRef<HTMLDivElement>(null);
  const [inkW, setInkW] = useState(0);
  const [viewW, setViewW] = useState(paper.pitch * 7.2);
  const [ready, setReady] = useState(false);
  const [play, setPlay] = useState(false);
  const dpr = useSyncExternalStore(subscribeDpr, readDpr, () => 1);

  const unitsPerPx = inkW > 0 ? viewW / inkW : 0;
  const strokeVars = {
    "--ink-min": unitsPerPx ? (Math.max(1.6, 2.1 / dpr) * unitsPerPx).toFixed(4) : "4",
    "--preview-bloom-ms": `${BLOOM_MS}ms`,
    "--preview-sweep-ms": `${Math.round(BLOOM_MS * 0.92)}ms`,
  } as CSSProperties;

  useEffect(() => {
    const el = inkRef.current;
    if (!el) return;
    const measure = () => setInkW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [showHand, ready]);

  // Measure true ink bounds in the DOM, then start the reveal — guarantees horizontal center.
  useEffect(() => {
    if (!showHand) return;
    const el = inkRef.current;
    if (!el) return;

    const svg = el.querySelector("svg");
    if (svg) {
      const nextW = centerInkSvg(svg, paper.pitch);
      if (nextW) setViewW(nextW);
    }
    setReady(true);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setPlay(true), reduce ? 0 : 100);
    return () => window.clearTimeout(t);
  }, [showHand, handSvg, paper.pitch]);

  return (
    <div className="setup-success-shell">
      <div
        className="setup-success-rise flex w-full flex-col items-center text-center"
        style={{ ["--d" as string]: "40ms" }}
      >
        <span className="setup-success-check mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-ok text-white shadow-[0_10px_28px_-14px_rgba(46,125,82,0.7)]">
          <CheckIcon className="h-5 w-5" animated />
        </span>
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          Setup complete
        </p>
        <h1 className="mt-2 font-display text-[1.75rem] leading-tight text-ink sm:text-[2.15rem]">
          Your handwriting is ready
        </h1>
      </div>

      {showHand ? (
        <div
          className="setup-success-rise setup-success-stage"
          style={{ ["--d" as string]: "140ms", ...strokeVars }}
          data-play={play ? "" : undefined}
          aria-label="Your handwriting"
        >
          <div className="preview-glow" aria-hidden />
          <div
            ref={inkRef}
            className={`setup-success-ink preview-ink ${ready ? "is-ready" : ""}`}
            data-play={play ? "" : undefined}
          >
            <div
              className="preview-ink-body setup-success-ink-body"
              dangerouslySetInnerHTML={{ __html: handSvg }}
            />
            <div
              className="preview-ink-veil"
              style={{ background: "var(--surface)" }}
              aria-hidden
            />
          </div>
          <div className="ink-sweep" aria-hidden />
          <div className="ink-spark" aria-hidden />
        </div>
      ) : (
        <p
          className="setup-success-rise mx-auto mt-6 max-w-md text-center text-[0.95rem] leading-relaxed text-ink-muted sm:text-base"
          style={{ ["--d" as string]: "160ms" }}
        >
          You’re set. Start writing anything in your own hand.
        </p>
      )}

      <div className="setup-success-rise mt-7 flex w-full justify-center sm:mt-8" style={{ ["--d" as string]: "420ms" }}>
        <button type="button" className="btn btn-primary min-w-[12rem]" onClick={onContinue}>
          Start writing <ArrowRightIcon />
        </button>
      </div>
    </div>
  );
}
