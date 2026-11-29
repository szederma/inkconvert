"use client";

import {
  joinPaperId,
  PAPER_COLORS,
  PAPER_STYLES,
  PAPERS,
  type PaperColorId,
  type PaperStyleId,
} from "@/lib/ink/types";

export function PaperStyleThumb({
  style,
  color,
  selected,
}: {
  style: PaperStyleId;
  color: PaperColorId;
  selected: boolean;
}) {
  const paper = PAPERS[joinPaperId(style, color)];
  const bg = paper.white ? "#fbfaf7" : "#f7f1dc";

  return (
    <div
      className={`relative aspect-[3/4] overflow-hidden rounded-[8px] border transition sm:aspect-[5/4] ${
        selected ? "border-accent ring-2 ring-accent/25" : "border-line"
      }`}
      style={{ background: bg }}
      aria-hidden
    >
      {/* Same GoodNotes paper preview used in the live page preview */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/templates/paper/previews/${paper.file}.jpg`}
        alt=""
        className="absolute inset-0 h-full w-full object-cover object-top"
        draggable={false}
      />
    </div>
  );
}

export function StrokeSample({ mm, color }: { mm: number; color: string }) {
  const h = Math.max(2, Math.min(14, mm * 12));
  return (
    <svg viewBox="0 0 72 24" className="h-6 w-full" aria-hidden>
      <path
        d="M4 16 C 18 4, 28 20, 40 10 S 58 6, 68 14"
        fill="none"
        stroke={color}
        strokeWidth={h}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SpacingSample({
  letterBoost,
  wordScale,
}: {
  letterBoost: number;
  wordScale: number;
}) {
  const letter = Math.max(-4, Math.round(2 + letterBoost * 55));
  const word = Math.round(4 + (wordScale - 0.7) * 22);
  return (
    <div className="flex items-end justify-center py-1" aria-hidden>
      <span className="font-display text-base text-ink" style={{ letterSpacing: letter }}>
        abc
      </span>
      <span className="font-display text-base text-ink" style={{ marginLeft: word, letterSpacing: letter }}>
        def
      </span>
    </div>
  );
}

export function SpacingSlider({
  label,
  hint,
  min,
  max,
  step,
  value,
  onChange,
  leftCaption,
  rightCaption,
}: {
  label: string;
  hint?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  leftCaption: string;
  rightCaption: string;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-ink-muted">{label}</span>
        {hint ? <span className="text-[11px] text-ink-faint">{hint}</span> : null}
      </span>
      <input
        className="w-full accent-[var(--accent)] pointer-coarse:h-9"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="flex justify-between text-[11px] text-ink-faint">
        <span>{leftCaption}</span>
        <span>{rightCaption}</span>
      </span>
    </label>
  );
}

export function PaperTypePicker({
  paperStyle,
  paperColor,
  onStyle,
  onColor,
}: {
  paperStyle: PaperStyleId;
  paperColor: PaperColorId;
  onStyle: (s: PaperStyleId) => void;
  onColor: (c: PaperColorId) => void;
}) {
  const paperId = joinPaperId(paperStyle, paperColor);
  return (
    <div className="space-y-4">
      <div>
        <p className="font-medium text-ink">Page</p>
        <p className="mt-0.5 text-xs text-ink-faint">
          Pick a layout and a paper colour. The preview updates instantly.
        </p>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium text-ink-muted">Page type</p>
        <div className="grid grid-cols-3 gap-2">
          {PAPER_STYLES.map((s) => {
            const selected = paperStyle === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onStyle(s.id)}
                className="text-left focus-visible:outline-none"
                aria-pressed={selected}
              >
                <PaperStyleThumb style={s.id} color={paperColor} selected={selected} />
                <span className="mt-1.5 block text-xs font-semibold text-ink">{s.label}</span>
                <span className="block text-[11px] text-ink-faint">{s.description}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium text-ink-muted">Paper colour</p>
        <div className="grid grid-cols-2 gap-2">
          {PAPER_COLORS.map((c) => {
            const selected = paperColor === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onColor(c.id)}
                className={`flex items-center gap-3 rounded-[8px] border px-3 py-2.5 text-left transition ${
                  selected
                    ? "border-accent bg-accent/5 ring-1 ring-accent/30"
                    : "border-line bg-white/40 hover:border-ink-faint"
                }`}
                aria-pressed={selected}
              >
                <span
                  className="h-10 w-10 shrink-0 rounded-[6px] border border-line shadow-sm"
                  style={{ background: c.swatch }}
                  aria-hidden
                />
                <span>
                  <span className="block text-sm font-semibold text-ink">{c.label}</span>
                  <span className="block text-xs text-ink-faint">{c.description}</span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-ink-faint">Active: {PAPERS[paperId].label}</p>
      </div>
    </div>
  );
}
