/**
 * Estimate personal handwriting style from enrolled glyphs (glyph units).
 * Used at upload time and applied during layout for a natural, non-geometric look.
 *
 * Estimates are deliberately conservative — over-reading “tremor” from corners
 * or mixing capital/lowercase sizes made earlier layouts look like scribbles.
 */
import type { Glyph } from "@/lib/ink/types";
import type { HandMetrics } from "./parseSheet";

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

function stddev(values: number[], mean: number): number {
  if (values.length < 2) return 0;
  let sum = 0;
  for (const v of values) {
    const d = v - mean;
    sum += d * d;
  }
  return Math.sqrt(sum / (values.length - 1));
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Lowercase body letters — comparable x-height for size jitter. */
const BODY_LETTERS = new Set("aceumnorsuvwxz".split(""));

/**
 * Measure slant, size variation, tremor and baseline wobble from stored samples.
 * Safe on empty / sparse sets — returns only fields it can estimate.
 */
export function estimateStyleFromGlyphs(glyphs: Glyph[]): HandMetrics {
  const slants: number[] = [];
  const bodyHeights: number[] = [];
  const allHeights: number[] = [];
  const tremors: number[] = [];

  for (const g of glyphs) {
    if (!g?.strokes?.length) continue;
    if ([...g.char].length !== 1 || g.char === " ") continue;

    let minY = Infinity;
    let maxY = -Infinity;

    for (const s of g.strokes) {
      if (!s?.length) continue;
      for (let i = 0; i < s.length; i++) {
        const p = s[i]!;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;

        if (i === 0) continue;
        const prev = s[i - 1]!;
        const dx = p.x - prev.x;
        const dy = p.y - prev.y;
        const len = Math.hypot(dx, dy);
        // Prefer near-vertical segments for slant (dx/dy).
        if (len > 0.03 && Math.abs(dy) > Math.abs(dx) * 0.7) {
          slants.push(dx / dy);
        }

        // Tremor only on nearly straight mid-segments — corners are not tremor.
        if (i + 1 < s.length && len > 0.02) {
          const next = s[i + 1]!;
          const dx2 = next.x - p.x;
          const dy2 = next.y - p.y;
          const len2 = Math.hypot(dx2, dy2);
          if (len2 < 0.02) continue;
          const dot = (dx * dx2 + dy * dy2) / (len * len2);
          if (dot < 0.92) continue; // sharp turn → skip
          const mx = (prev.x + next.x) / 2;
          const my = (prev.y + next.y) / 2;
          const dev = Math.hypot(p.x - mx, p.y - my);
          if (dev < 0.08) tremors.push(dev);
        }
      }
    }

    if (Number.isFinite(minY) && Number.isFinite(maxY)) {
      const h = maxY - minY;
      if (h > 0.15) {
        allHeights.push(h);
        if (BODY_LETTERS.has(g.char)) bodyHeights.push(h);
      }
    }
  }

  const out: HandMetrics = {};

  const slantMed = median(slants);
  if (slantMed != null) {
    // Gentle personal lean only — strong shear wrecks letter shapes.
    out.slant = clamp(slantMed, -0.18, 0.22);
  }

  const heightPool = bodyHeights.length >= 4 ? bodyHeights : allHeights;
  if (heightPool.length >= 4) {
    const medH = median(heightPool)!;
    const sd = stddev(heightPool, medH);
    out.sizeJitter = clamp(sd / Math.max(0.2, medH), 0.012, 0.08);
    out.baselineWobble = clamp((sd / medH) * 0.22, 0.004, 0.028);
  }

  const tremMed = median(tremors);
  if (tremMed != null) {
    out.tremor = clamp(tremMed * 1.4, 0.002, 0.016);
  }

  return out;
}

/** Merge sentence spacing metrics with style estimated from all glyphs. */
export function mergeHandMetrics(spacing: HandMetrics, style: HandMetrics): HandMetrics {
  return { ...spacing, ...style };
}
