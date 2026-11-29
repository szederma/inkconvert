import type { HandMetrics } from "./parseSheet";

export type { HandMetrics };

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/** Read spacing + style metrics from a hands.metrics jsonb value. */
export function parseHandMetrics(raw: unknown): HandMetrics {
  if (!raw || typeof raw !== "object") return {};
  const o = raw as Record<string, unknown>;
  const out: HandMetrics = {};
  const letterSpacing = num(o.letterSpacing);
  const wordSpacing = num(o.wordSpacing);
  const slant = num(o.slant);
  const sizeJitter = num(o.sizeJitter);
  const tremor = num(o.tremor);
  const baselineWobble = num(o.baselineWobble);
  if (letterSpacing != null) out.letterSpacing = letterSpacing;
  if (wordSpacing != null) out.wordSpacing = wordSpacing;
  if (slant != null) out.slant = slant;
  if (sizeJitter != null) out.sizeJitter = sizeJitter;
  if (tremor != null) out.tremor = tremor;
  if (baselineWobble != null) out.baselineWobble = baselineWobble;
  return out;
}

/** Keep previous metrics; overwrite only fields present on this upload (partial sheets OK). */
export function mergePersistedMetrics(prev: unknown, next: HandMetrics): HandMetrics {
  return { ...parseHandMetrics(prev), ...parseHandMetrics(next) };
}

/** Options fragment for layoutText from learned hand metrics. */
export function layoutOptionsFromMetrics(metrics: HandMetrics): {
  letterSpacing?: number;
  wordSpacing?: number;
  slant?: number;
  sizeJitter?: number;
  tremor?: number;
  baselineWobble?: number;
} {
  const opts: {
    letterSpacing?: number;
    wordSpacing?: number;
    slant?: number;
    sizeJitter?: number;
    tremor?: number;
    baselineWobble?: number;
  } = {};
  if (metrics.letterSpacing != null) opts.letterSpacing = metrics.letterSpacing;
  if (metrics.wordSpacing != null) opts.wordSpacing = metrics.wordSpacing;
  if (metrics.slant != null) opts.slant = metrics.slant;
  if (metrics.sizeJitter != null) opts.sizeJitter = metrics.sizeJitter;
  if (metrics.tremor != null) opts.tremor = metrics.tremor;
  if (metrics.baselineWobble != null) opts.baselineWobble = metrics.baselineWobble;
  return opts;
}
