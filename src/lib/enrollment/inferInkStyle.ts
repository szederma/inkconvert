/**
 * Infer pen tool, tip size, and ink colour from GoodNotes strokes in a sheet upload.
 * Widths are GoodNotes canvas units; colours are RGBA 0..1.
 *
 * Ink colour is preserved as the exact `#rrggbb` code from the file (not snapped to a
 * nearby palette swatch with a different hex).
 */
import {
  INK_COLORS,
  inkColorIdForHex,
  rgbaToHex,
  type InkColorId,
} from "@/lib/ink/papers";
import { PEN_SIZE_PRESETS, type PenSizeId, type PenToolId } from "@/lib/ink/pens";
import type { LearnedPenStyle } from "@/lib/ink/preferences";

export type InkStrokeSample = {
  /** Absolute stroke width in GoodNotes canvas units. */
  width: number;
  color: [number, number, number, number];
  /** Present for fountain / brush (pressure) pens. */
  pressureRadii?: number[];
};

/** Canvas units → mm (inverse of `mmToCanvas`). */
export function canvasWidthToMm(canvasW: number): number {
  if (!Number.isFinite(canvasW) || canvasW <= 0) return 0.3;
  return (canvasW * 25.4 * 6) / (72 * 11);
}

function median(values: number[]): number | undefined {
  if (!values.length) return undefined;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1]! + s[m]!) / 2;
}

function mean(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function coeffVar(values: number[]): number {
  if (values.length < 3) return 0;
  const m = mean(values);
  if (m <= 1e-6) return 0;
  let sum = 0;
  for (const v of values) {
    const d = v - m;
    sum += d * d;
  }
  return Math.sqrt(sum / (values.length - 1)) / m;
}

function nearestSizeId(mm: number): { id: PenSizeId; mm: number } {
  let best: (typeof PEN_SIZE_PRESETS)[number] = PEN_SIZE_PRESETS[1]!; // 0.3
  let bestDist = Infinity;
  for (const s of PEN_SIZE_PRESETS) {
    const d = Math.abs(s.bodyWidthMm - mm);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  // Keep measured mm if it's clearly between presets (custom tip).
  if (bestDist > 0.06) {
    const rounded = Math.round(Math.min(2.5, Math.max(0.1, mm)) * 100) / 100;
    return { id: best.id, mm: rounded };
  }
  return { id: best.id, mm: best.bodyWidthMm };
}

/**
 * Pick the exact ink colour code from the sheet.
 * Votes by rounded `#rrggbb` so the saved preference matches GoodNotes’ colour chip.
 */
export function dominantInkHex(samples: InkStrokeSample[]): {
  hex: string;
  rgba: [number, number, number, number];
} {
  const votes = new Map<string, { n: number; r: number; g: number; b: number; a: number }>();
  for (const s of samples) {
    const [r, g, b, a] = s.color;
    if (a < 0.35) continue;
    const hex = rgbaToHex(r, g, b);
    const cur = votes.get(hex) ?? { n: 0, r: 0, g: 0, b: 0, a: 0 };
    cur.n++;
    // Keep the mean of the floats that rounded to this hex (stable re-encode).
    cur.r += r;
    cur.g += g;
    cur.b += b;
    cur.a += a;
    votes.set(hex, cur);
  }

  const best = [...votes.entries()].sort((a, b) => b[1].n - a[1].n)[0];
  if (!best) {
    return { hex: "#1e1b1b", rgba: [30 / 255, 27 / 255, 27 / 255, 1] };
  }
  const [, agg] = best;
  const rgba: [number, number, number, number] = [
    agg.r / agg.n,
    agg.g / agg.n,
    agg.b / agg.n,
    agg.a / agg.n,
  ];
  // Prefer the voted hex key (exact code users see) over re-rounding the mean.
  return { hex: best[0], rgba };
}

/**
 * Map a measured colour to preferences.
 * Always keeps the exact hex; uses a named palette id only when that hex is identical.
 */
export function resolveInkColorFromRgba(
  r: number,
  g: number,
  b: number,
): { colorId: InkColorId | "custom"; customColor: string } {
  const hex = rgbaToHex(r, g, b);
  const colorId = inkColorIdForHex(hex);
  return colorId === "custom" ? { colorId: "custom", customColor: hex } : { colorId, customColor: hex };
}

/**
 * Infer pen / tip / ink from sheet strokes. Returns null if there isn’t enough ink to trust.
 */
export function inferInkStyle(samples: InkStrokeSample[]): LearnedPenStyle | null {
  const usable = samples.filter(
    (s) =>
      Number.isFinite(s.width) &&
      s.width > 0.35 &&
      s.width < 40 &&
      s.color[3] >= 0.35,
  );
  if (usable.length < 8) return null;

  const widths = usable.map((s) => s.width);
  const medW = median(widths);
  if (medW == null) return null;
  const sizeMmRaw = canvasWidthToMm(medW);
  const size = nearestSizeId(sizeMmRaw);

  const pressureStrokes = usable.filter((s) => (s.pressureRadii?.length ?? 0) >= 3);
  const pressureShare = pressureStrokes.length / usable.length;
  const strokeCvs: number[] = [];
  const relWidths: number[] = [];
  for (const s of pressureStrokes) {
    const radii = s.pressureRadii!.filter((r) => Number.isFinite(r) && r > 0);
    const med = median(radii);
    if (!med) continue;
    strokeCvs.push(coeffVar(radii));
    for (const r of radii) relWidths.push(r / med);
  }
  // Upper quartile: one shaky stroke shouldn't turn a ballpoint into a fountain pen.
  const widthCv = percentile(strokeCvs, 0.75) ?? 0;
  // Also use stroke-to-stroke width variation for uniform pens that were resized.
  const strokeCv = coeffVar(widths);

  let penTool: PenToolId;
  if (pressureShare >= 0.2 && widthCv >= 0.1) {
    // Brush: very expressive width swings and/or a thick tip.
    penTool = widthCv >= 0.35 || (size.mm >= 0.6 && widthCv >= 0.22) ? "brush" : "fountain";
  } else if (pressureShare >= 0.12 && widthCv >= 0.07) {
    penTool = "fountain";
  } else if (size.mm <= 0.22 && strokeCv < 0.18) {
    penTool = "fineliner";
  } else {
    penTool = "ballpoint";
  }

  const ink = dominantInkHex(usable);
  // Exact GoodNotes colour code only — never snap to a nearby palette hex.
  const matchedId = inkColorIdForHex(ink.hex);

  let confidence: LearnedPenStyle["confidence"] = "medium";
  if (usable.length >= 40 && (pressureShare >= 0.2 || strokeCv < 0.25)) confidence = "high";
  else if (usable.length < 16) confidence = "low";

  let widthRange: [number, number] | undefined;
  if ((penTool === "fountain" || penTool === "brush") && relWidths.length >= 30) {
    const thin = percentile(relWidths, 0.08);
    const thick = percentile(relWidths, 0.92);
    if (thin != null && thick != null && thick > thin) {
      widthRange = [round2(Math.max(0.2, thin)), round2(Math.min(3, thick))];
    }
  }

  return {
    penTool,
    penSizeId: size.id,
    penSizeMm: size.mm,
    // Named id only when the file’s hex is byte-identical to a built-in swatch.
    colorId: matchedId,
    customColor: ink.hex,
    ...(widthRange ? { widthRange } : {}),
    learnedAt: new Date().toISOString(),
    strokeCount: usable.length,
    confidence,
  };
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function percentile(values: number[], q: number): number | undefined {
  if (!values.length) return undefined;
  const s = [...values].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
}

export function learnedPenSummary(learned: LearnedPenStyle): string {
  const tool =
    learned.penTool === "ballpoint"
      ? "Ballpoint"
      : learned.penTool === "fountain"
        ? "Fountain pen"
        : learned.penTool === "fineliner"
          ? "Fineliner"
          : "Brush pen";
  const hex = (learned.customColor ?? "").toUpperCase();
  const named =
    INK_COLORS.find((c) => c.hex.toUpperCase() === hex)?.label ??
    (learned.colorId !== "custom"
      ? INK_COLORS.find((c) => c.id === learned.colorId)?.label
      : undefined);
  const color = hex ? (named && named.toUpperCase() !== hex ? `${named} ${hex}` : hex) : named ?? "custom ink";
  const range = learned.widthRange
    ? ` · width ${learned.widthRange[0].toFixed(2)}×–${learned.widthRange[1].toFixed(2)}×`
    : "";
  return `${tool} · ${learned.penSizeMm.toFixed(2)} mm · ${color}${range}`;
}
