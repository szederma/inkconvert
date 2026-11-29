import { readGoodnotes } from "@/lib/ink/goodnotes";
import { geometryToPolyline } from "@/lib/ink/goodnotes/stroke";
import type { Glyph, Stroke } from "@/lib/ink/types";
import {
  allSheetCells,
  layoutSheetCells,
  SHEET_INSTRUCTION_PAGES,
  SHEET_LAYOUT,
  sheetCellMetrics,
  type SheetCell,
} from "./charset";
import { normalizeLanguageIds, type LanguageId } from "./languages";
import { buildSlotsFromCharOrder } from "./sheetPlan";
import { estimateStyleFromGlyphs, mergeHandMetrics } from "./styleMetrics";
import {
  customSheetCells,
  identifyInkConvertSheet,
  NOT_INKCONVERT_SHEET_ERROR,
  type CustomSheetSpec,
  type FullSheetSpec,
} from "./sheetSpec";
import { inferInkStyle, type InkStrokeSample } from "./inferInkStyle";
import type { LearnedPenStyle } from "@/lib/ink/preferences";

/** Personal style learned from the character sheet (glyph units / unitless ratios). */
export interface HandMetrics {
  /** Extra gap between letters inside a word. */
  letterSpacing?: number;
  /** Width of a word space. */
  wordSpacing?: number;
  /** Typical lean: dx/dy on vertical strokes (positive = right lean). */
  slant?: number;
  /** Relative size variation across samples (0.02–0.22). */
  sizeJitter?: number;
  /** Micro path irregularity from real pen strokes. */
  tremor?: number;
  /** Soft baseline wander along a line. */
  baselineWobble?: number;
}

export interface ParseResult {
  glyphs: Glyph[];
  coverage: Record<string, number>;
  strokeCount: number;
  warnings: string[];
  metrics: HandMetrics;
  /** How many sentence write-boxes had ink (full sheet only). */
  sentencesFilled: number;
  /** Pen / tip / ink colour inferred from the strokes in this file. */
  learnedPen?: LearnedPenStyle;
  /** Set when the file is a "selected letters" sheet rather than the full calibration sheet. */
  customSheet?: CustomSheetSpec;
  /** Embedded full-sheet metadata from newer downloads, when present. */
  fullSheet?: FullSheetSpec;
  /** Every character that has boxes on this sheet, filled or not. */
  sheetChars?: string[];
  assignment: {
    matchedStrokes: number;
    ambiguousMatches: number;
    weakMatches: number;
  };
}

type StrokeItem = {
  s: Stroke;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
};

type Cluster = {
  strokes: Stroke[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

function strokeBounds(points: { x: number; y: number }[]) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

/** Intersection area of stroke bbox with a write box (higher = better match). */
function hitScore(
  cell: SheetCell,
  bnds: { minX: number; maxX: number; minY: number; maxY: number; cx: number; cy: number },
): number {
  // Sentence lines are tall and wide — allow a little drift above the baseline box.
  const pad = cell.kind === "sentence" ? 22 : 10;
  // The label band right above a box belongs to that box only, so accents and dots written
  // a little high (Í, Ő, i) stay with their letter instead of being dropped.
  const up = cell.kind === "sentence" ? 18 : SHEET_LAYOUT.labelHeight;
  const x0 = cell.x - pad;
  const y0 = cell.y - up;
  const x1 = cell.x + cell.w + pad;
  const y1 = cell.y + cell.h + pad;

  const ix0 = Math.max(x0, bnds.minX);
  const iy0 = Math.max(y0, bnds.minY);
  const ix1 = Math.min(x1, bnds.maxX);
  const iy1 = Math.min(y1, bnds.maxY);
  const iw = ix1 - ix0;
  const ih = iy1 - iy0;
  if (iw <= 0 || ih <= 0) {
    // Center-point fallback for thin strokes that barely clip the box.
    if (bnds.cx >= x0 && bnds.cx <= x1 && bnds.cy >= y0 && bnds.cy <= y1) return 1;
    return 0;
  }
  return iw * ih;
}

function median(values: number[]): number | undefined {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const m = sorted.length >> 1;
  return sorted.length % 2 ? sorted[m] : ((sorted[m - 1]! + sorted[m]!) / 2);
}

/** Drop extreme outliers, then median — more stable on messy sentence lines. */
function robustMedian(values: number[]): number | undefined {
  if (!values.length) return undefined;
  if (values.length < 4) return median(values);
  const sorted = [...values].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.15)]!;
  const hi = sorted[Math.floor(sorted.length * 0.85)]!;
  return median(sorted.filter((v) => v >= lo && v <= hi));
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n));
}

function toItems(strokes: Stroke[]): StrokeItem[] {
  return strokes
    .map((s) => {
      const b = strokeBounds(s);
      return { s, ...b };
    })
    .sort((a, b) => a.minX - b.minX || a.cx - b.cx);
}

function clusterItems(items: StrokeItem[], splitGap: number): Cluster[] {
  const clusters: Cluster[] = [];
  let current: Stroke[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const it of items) {
    if (current.length && it.minX - maxX > splitGap) {
      clusters.push({ strokes: current, minX, maxX, minY, maxY });
      current = [];
      minX = Infinity;
      maxX = -Infinity;
      minY = Infinity;
      maxY = -Infinity;
    }
    current.push(it.s);
    minX = Math.min(minX, it.minX);
    maxX = Math.max(maxX, it.maxX);
    minY = Math.min(minY, it.minY);
    maxY = Math.max(maxY, it.maxY);
  }
  if (current.length) clusters.push({ strokes: current, minX, maxX, minY, maxY });
  return clusters;
}

/** Adaptive L→R clustering; optional expected count nudges the split threshold. */
function segmentByGap(items: StrokeItem[], expectedCount?: number): Cluster[] {
  if (!items.length) return [];
  if (items.length === 1) {
    const it = items[0]!;
    return [{ strokes: [it.s], minX: it.minX, maxX: it.maxX, minY: it.minY, maxY: it.maxY }];
  }

  const gaps: number[] = [];
  for (let i = 1; i < items.length; i++) {
    gaps.push(items[i]!.minX - items[i - 1]!.maxX);
  }
  const positive = gaps.filter((g) => g > 0).sort((a, b) => a - b);
  let splitGap = Math.max(4, (positive[Math.floor(positive.length / 2)] ?? 8) * 0.85);

  let clusters = clusterItems(items, splitGap);

  if (expectedCount && expectedCount > 1 && Math.abs(clusters.length - expectedCount) > 1) {
    const ranked = [...gaps].sort((a, b) => b - a);
    const idx = Math.min(ranked.length - 1, Math.max(0, expectedCount - 2));
    const candidate = ranked[idx];
    if (candidate != null && candidate > 2) {
      splitGap = Math.max(3, candidate * 0.92);
      clusters = clusterItems(items, splitGap);
    }
  }

  return clusters;
}

/**
 * Word boundaries are the large gaps. Letter gaps stay small.
 * Uses the gap histogram so cursive + print both work.
 */
function segmentWords(items: StrokeItem[], expectedWords: number, unit: number): Cluster[] {
  if (!items.length) return [];
  if (expectedWords <= 1) {
    const b = strokeBounds(items.flatMap((it) => it.s));
    return [
      {
        strokes: items.map((it) => it.s),
        minX: b.minX,
        maxX: b.maxX,
        minY: b.minY,
        maxY: b.maxY,
      },
    ];
  }

  const gaps: number[] = [];
  for (let i = 1; i < items.length; i++) {
    gaps.push(items[i]!.minX - items[i - 1]!.maxX);
  }
  const positive = gaps.filter((g) => g > 0).sort((a, b) => a - b);
  if (!positive.length) return segmentByGap(items, expectedWords);

  const med = positive[Math.floor(positive.length / 2)] ?? unit * 0.15;
  const p75 = positive[Math.floor(positive.length * 0.75)] ?? med;
  // Word gaps sit well above letter gaps; floor by a fraction of the line pitch.
  let wordSplit = Math.max(med * 2.15, p75 * 1.05, unit * 0.22);

  let clusters = clusterItems(items, wordSplit);

  // Nudge toward the expected word count using the largest gaps.
  if (Math.abs(clusters.length - expectedWords) > 1) {
    const ranked = [...gaps].sort((a, b) => b - a);
    const idx = Math.min(ranked.length - 1, Math.max(0, expectedWords - 2));
    const candidate = ranked[idx];
    if (candidate != null && candidate > unit * 0.12) {
      wordSplit = Math.max(unit * 0.14, candidate * 0.88);
      clusters = clusterItems(items, wordSplit);
    }
  }

  // If still far off, fall back to generic expected-count segmentation.
  if (Math.abs(clusters.length - expectedWords) > Math.max(2, Math.floor(expectedWords * 0.45))) {
    return segmentByGap(items, expectedWords);
  }
  return clusters;
}

function gapBetween(a: Cluster, b: Cluster) {
  return b.minX - a.maxX;
}

function normalizeGlyph(
  char: string,
  variant: number,
  strokes: Stroke[],
  cell: { x: number; y: number; w: number; h: number },
): Glyph {
  const { unit, baselineY } = sheetCellMetrics(cell);
  let minX = Infinity;
  let maxX = -Infinity;

  for (const s of strokes) {
    for (const p of s) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
    }
  }
  if (!Number.isFinite(minX)) {
    return { char, variant, strokes: [], advance: 0.45 };
  }

  const norm: Stroke[] = strokes.map((s) =>
    s.map((p) => ({
      x: (p.x - minX) / unit,
      y: (p.y - baselineY) / unit,
      p: p.p,
    })),
  );

  // Tight right bearing — learned letterSpacing fills the rest of the natural gap.
  const advance = Math.max(0.22, (maxX - minX) / unit + 0.06);
  return { char: char.normalize("NFC"), variant, strokes: norm, advance };
}

interface SentenceHarvest {
  /** Letters cut from the sentence — measured for slant / size / tremor, never saved as samples. */
  styleSamples: Glyph[];
  letterGaps: number[];
  wordGaps: number[];
  /** Bottom of letter clusters relative to the cell baseline (glyph units). */
  baselineDeltas: number[];
  warnings: string[];
  ok: boolean;
}

/**
 * Two-pass sentence parse: words by large gaps, letters inside words.
 * Sentences only teach rhythm and style (spacing, baseline, slant…); letter shapes come
 * from the character boxes alone.
 */
function harvestSentence(strokes: Stroke[], prompt: string, cell: SheetCell): SentenceHarvest {
  const warnings: string[] = [];
  const styleSamples: Glyph[] = [];
  const letterGaps: number[] = [];
  const wordGaps: number[] = [];
  const baselineDeltas: number[] = [];

  const wordsExpected = prompt
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => [...w.normalize("NFC")]);
  if (!wordsExpected.length || !strokes.length) {
    return { styleSamples, letterGaps, wordGaps, baselineDeltas, warnings, ok: false };
  }

  const { unit, baselineY } = sheetCellMetrics(cell);
  const items = toItems(strokes);
  const wordClusters = segmentWords(items, wordsExpected.length, unit);

  const wordsOk =
    wordClusters.length >= Math.max(1, Math.ceil(wordsExpected.length * 0.45)) &&
    Math.abs(wordClusters.length - wordsExpected.length) <=
      Math.max(1, Math.floor(wordsExpected.length * 0.55));

  if (!wordsOk) {
    // Fall back: one letter-segmentation pass over the whole line (still learn letter gaps).
    const expectedChars = wordsExpected.flat().filter((c) => /[\p{L}\p{N}]/u.test(c));
    const letterClusters = segmentByGap(items, expectedChars.length);
    if (letterClusters.length >= Math.min(6, Math.ceil(expectedChars.length * 0.4))) {
      letterClusters.forEach((cluster, i) => {
        const ch = expectedChars[i];
        if (!ch) return;
        const g = normalizeGlyph(ch, i, cluster.strokes, cell);
        if (!g.strokes.length) return;
        styleSamples.push(g);
        baselineDeltas.push((cluster.maxY - baselineY) / unit);
        if (i > 0) {
          const gap = gapBetween(letterClusters[i - 1]!, cluster) / unit;
          if (gap > -0.08 && gap < 1.4) letterGaps.push(Math.max(0, gap));
        }
      });
      // Infer word gaps from the prompt’s space positions when letter count roughly matches.
      if (Math.abs(letterClusters.length - expectedChars.length) <= 2) {
        let li = 0;
        for (let wi = 0; wi < wordsExpected.length; wi++) {
          const len = wordsExpected[wi]!.filter((c) => /[\p{L}\p{N}]/u.test(c)).length;
          if (wi > 0 && li > 0 && li < letterClusters.length) {
            const gap = gapBetween(letterClusters[li - 1]!, letterClusters[li]!) / unit;
            if (gap > 0.12 && gap < 4) wordGaps.push(gap);
          }
          li += len;
        }
      }
      return {
        styleSamples,
        letterGaps,
        wordGaps,
        baselineDeltas,
        warnings,
        ok: letterGaps.length + wordGaps.length > 0,
      };
    }
    warnings.push(
      `Sentence line “${prompt.slice(0, 28)}…” had unclear spacing — letter boxes still count.`,
    );
    return { styleSamples, letterGaps, wordGaps, baselineDeltas, warnings, ok: false };
  }

  const nWords = Math.min(wordClusters.length, wordsExpected.length);
  let lettersLearned = 0;

  for (let wi = 0; wi < nWords; wi++) {
    if (wi > 0) {
      const gap = gapBetween(wordClusters[wi - 1]!, wordClusters[wi]!) / unit;
      if (gap > 0.08 && gap < 4.5) wordGaps.push(gap);
    }

    const expected = wordsExpected[wi]!.filter((c) => c !== " ");
    const wordItems = toItems(wordClusters[wi]!.strokes);
    const letterClusters = segmentByGap(wordItems, expected.length);
    const lettersOk =
      letterClusters.length >= Math.max(1, Math.ceil(expected.length * 0.5)) &&
      Math.abs(letterClusters.length - expected.length) <= Math.max(1, Math.floor(expected.length * 0.45));

    // Cursive words that don't split into letters still give their word gap.
    if (!lettersOk) continue;

    const nLetters = Math.min(letterClusters.length, expected.length);
    for (let li = 0; li < nLetters; li++) {
      const ch = expected[li]!;
      const g = normalizeGlyph(ch, wi * 40 + li, letterClusters[li]!.strokes, cell);
      if (!g.strokes.length) continue;
      styleSamples.push(g);
      lettersLearned++;
      baselineDeltas.push((letterClusters[li]!.maxY - baselineY) / unit);

      if (li > 0) {
        const gap = gapBetween(letterClusters[li - 1]!, letterClusters[li]!) / unit;
        // Ink-to-ink gap between letters (advance already carries side bearing later).
        if (gap > -0.08 && gap < 1.4) letterGaps.push(Math.max(0, gap));
      }
    }
  }

  return {
    styleSamples,
    letterGaps,
    wordGaps,
    baselineDeltas,
    warnings,
    ok: wordGaps.length > 0 || letterGaps.length > 0 || lettersLearned > 0,
  };
}

function finalizeMetrics(
  letterGaps: number[],
  wordGaps: number[],
  baselineDeltas: number[],
): HandMetrics {
  const metrics: HandMetrics = {};
  const letterMed = robustMedian(letterGaps);
  const wordMed = robustMedian(wordGaps);

  // Glyph advances already include ~0.12 right bearing; residual ink gap → extra letterSpacing.
  if (letterMed != null) {
    metrics.letterSpacing = clamp(Math.max(0, letterMed - 0.06) * 0.75, 0, 0.12);
  }
  // Word gap is nearly the space advance users expect on ruled paper.
  if (wordMed != null) {
    metrics.wordSpacing = clamp(wordMed * 0.94, 0.2, 1.2);
  }

  // Soft baseline wander from how letter bottoms sit on the sentence line.
  if (baselineDeltas.length >= 6) {
    const med = median(baselineDeltas) ?? 0;
    const spread = robustMedian(baselineDeltas.map((d) => Math.abs(d - med)));
    if (spread != null) {
      metrics.baselineWobble = clamp(spread * 0.55, 0.004, 0.03);
    }
  }

  return metrics;
}

type PageInk = {
  strokes: Stroke[];
  /** Parallel metadata for pen/ink inference (same length as strokes, optional holes). */
  samples?: (InkStrokeSample | null)[];
};

/** Assign page ink to sheet boxes, harvest glyphs + spacing (shared by file parse + tests). */
export function collectFromPageInk(
  pages: PageInk[],
  cells: SheetCell[],
  opts: { customSheet?: boolean; pageCountHint?: number } = {},
): Omit<ParseResult, "customSheet"> {
  const byPage = new Map<number, SheetCell[]>();
  for (const cell of cells) {
    const list = byPage.get(cell.page) ?? [];
    list.push(cell);
    byPage.set(cell.page, list);
  }

  const warnings: string[] = [];
  const byCell = new Map<number, Stroke[]>();
  const inkSamples: InkStrokeSample[] = [];
  let strokeCount = 0;
  let matchedStrokes = 0;
  let ambiguousMatches = 0;
  let weakMatches = 0;

  pages.forEach((page, pageIndex) => {
    const pageCells = byPage.get(pageIndex) ?? [];
    if (!pageCells.length) return;
    page.strokes.forEach((stroke, si) => {
      if (stroke.length < 2) return;
      strokeCount++;
      const bnds = strokeBounds(stroke);
      let best: SheetCell | undefined;
      let bestScore = 0;
      let secondScore = 0;
      for (const c of pageCells) {
        const score = hitScore(c, bnds);
        if (score > bestScore) {
          secondScore = bestScore;
          bestScore = score;
          best = c;
        } else if (score > secondScore) {
          secondScore = score;
        }
      }
      if (!best) return;
      matchedStrokes++;
      const strokeArea = Math.max(1, (bnds.maxX - bnds.minX) * (bnds.maxY - bnds.minY));
      const coverageRatio = bestScore / strokeArea;
      if (coverageRatio < 0.12) weakMatches++;
      if (secondScore > 0 && secondScore / Math.max(bestScore, 1) > 0.72) ambiguousMatches++;
      const list = byCell.get(best.index) ?? [];
      list.push(stroke);
      byCell.set(best.index, list);
      const sample = page.samples?.[si];
      if (sample) inkSamples.push(sample);
    });
  });

  const glyphs: Glyph[] = [];
  const coverage: Record<string, number> = {};
  const allLetterGaps: number[] = [];
  const allWordGaps: number[] = [];
  const allBaselineDeltas: number[] = [];
  const sentenceStyleSamples: Glyph[] = [];
  let sentencesFilled = 0;
  let sentencesLearned = 0;

  for (const cell of cells) {
    const strokes = byCell.get(cell.index);
    if (!strokes?.length) continue;

    // Sentence ink never becomes a letter, pair or space sample, only rhythm metrics.
    if (cell.kind === "sentence") {
      if (!cell.prompt) continue;
      sentencesFilled++;
      const harvested = harvestSentence(strokes, cell.prompt, cell);
      warnings.push(...harvested.warnings);
      allLetterGaps.push(...harvested.letterGaps);
      allWordGaps.push(...harvested.wordGaps);
      allBaselineDeltas.push(...harvested.baselineDeltas);
      sentenceStyleSamples.push(...harvested.styleSamples);
      if (harvested.ok) sentencesLearned++;
      continue;
    }

    if (!cell.char || cell.char.startsWith("__")) continue;
    const key = cell.char.normalize("NFC");
    glyphs.push(normalizeGlyph(key, cell.variantIndex, strokes, cell));
    coverage[key] = (coverage[key] ?? 0) + 1;
  }

  const spacingMetrics = finalizeMetrics(allLetterGaps, allWordGaps, allBaselineDeltas);
  // Natural sentence writing is the best read of slant / size rhythm, so it joins the style estimate.
  const styleMetrics = estimateStyleFromGlyphs([...glyphs, ...sentenceStyleSamples]);
  // Sentence spacing / baseline wins over glyph-only estimates when present.
  const metrics = mergeHandMetrics(styleMetrics, spacingMetrics);

  const filled = Object.keys(coverage).length;
  if (strokeCount === 0) {
    warnings.push(
      "No ink strokes found. Export the filled notebook as a .goodnotes file from GoodNotes (not PDF).",
    );
  } else if (filled === 0 && sentencesFilled === 0) {
    warnings.push("Ink was found, but none landed inside the writing boxes. Write inside the white boxes.");
  } else if (filled < 10 && !opts.customSheet) {
    warnings.push(
      `Saved ${filled} character(s) from this upload. Partial sheets are fine — fill more and upload again anytime.`,
    );
  }

  if (!opts.customSheet) {
    const sentenceCells = cells.filter((c) => c.kind === "sentence").length;
    if (sentenceCells > 0 && sentencesFilled === 0) {
      warnings.push(
        "The sentence lines at the end were empty. Copy those sentences in your normal handwriting so we can learn your letter and word spacing.",
      );
    } else if (sentencesFilled > 0 && sentencesLearned === 0) {
      warnings.push(
        "Sentence ink was found, but spacing couldn’t be read clearly. Write on the baseline with natural gaps between words.",
      );
    }
  }

  const expectedPages = opts.pageCountHint ?? Math.max(...cells.map((c) => c.page), 0) + 1;
  if (pages.length > 0 && pages.length < expectedPages) {
    warnings.push(
      `This file has ${pages.length} page(s); the full sheet has ${expectedPages}. That’s OK — upload more pages when ready.`,
    );
  }

  const learnedPen = inferInkStyle(inkSamples) ?? undefined;
  if (learnedPen) {
    const tool =
      learnedPen.penTool === "ballpoint"
        ? "Ballpoint"
        : learnedPen.penTool === "fountain"
          ? "Fountain pen"
          : learnedPen.penTool === "fineliner"
            ? "Fineliner"
            : "Brush pen";
    const inkCode = learnedPen.customColor?.toUpperCase();
    warnings.unshift(
      inkCode
        ? `Detected ${tool} · ${learnedPen.penSizeMm.toFixed(2)} mm tip · ink ${inkCode}. Saved to your Style.`
        : `Detected ${tool} · ${learnedPen.penSizeMm.toFixed(2)} mm tip from your ink. Applied to your Style; you can change it any time.`,
    );
  }

  return {
    glyphs,
    coverage,
    strokeCount,
    warnings,
    metrics,
    sentencesFilled,
    learnedPen,
    assignment: { matchedStrokes, ambiguousMatches, weakMatches },
  };
}

/**
 * Parse a filled InkConvert calibration `.goodnotes` into glyphs + spacing metrics.
 * Sentence lines teach word/letter rhythm and style only — no letter samples come from them.
 */
export function parseCalibrationSheet(
  file: Uint8Array,
  langs: LanguageId[] = ["en"],
): ParseResult {
  const languageIds = normalizeLanguageIds(langs);
  const identity = identifyInkConvertSheet(file);
  // Refuse to invent letter boxes for arbitrary notebooks — only marked InkConvert sheets.
  if (!identity) {
    throw new Error(NOT_INKCONVERT_SHEET_ERROR);
  }
  const gn = readGoodnotes(file);
  const customSheet = identity.kind === "custom" ? identity.spec : undefined;
  const fullSheet = identity.kind === "full" ? identity.spec : undefined;
  const cells = customSheet
    ? customSheetCells(customSheet)
    : fullSheet?.chars?.length
      ? layoutSheetCells(
          buildSlotsFromCharOrder(fullSheet.chars, languageIds, fullSheet.layout),
          SHEET_INSTRUCTION_PAGES,
        )
      : allSheetCells(languageIds, fullSheet?.layout ?? 1);

  if (!gn.pages.length) {
    return {
      glyphs: [],
      coverage: {},
      strokeCount: 0,
      warnings: ["No pages in file"],
      metrics: {},
      sentencesFilled: 0,
      learnedPen: undefined,
      customSheet,
      fullSheet,
      assignment: { matchedStrokes: 0, ambiguousMatches: 0, weakMatches: 0 },
    };
  }

  const pages = gn.pages.map((page) => {
    const strokes: Stroke[] = [];
    const samples: (InkStrokeSample | null)[] = [];
    for (const rec of page.strokes) {
      if (rec.deleted) continue;
      const [r, g, b, a] = rec.color;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (a < 0.35 || lum > 0.62 || (r > 0.55 && g > 0.55 && b > 0.55)) continue;
      if (rec.geometry.width < 0.55 && lum > 0.45) continue;
      const points = geometryToPolyline(rec.geometry);
      if (points.length < 2) continue;
      strokes.push(
        points.map((p) =>
          typeof p.p === "number" ? { x: p.x, y: p.y, p: p.p } : { x: p.x, y: p.y },
        ),
      );
      samples.push({
        width: rec.geometry.width,
        color: rec.color,
        pressureRadii: rec.geometry.pressureRadii,
      });
    }
    return { strokes, samples };
  });

  return {
    ...collectFromPageInk(pages, cells, {
      customSheet: Boolean(customSheet),
      pageCountHint: Math.max(...cells.map((c) => c.page), 0) + 1,
    }),
    customSheet,
    fullSheet,
    sheetChars: [...new Set(cells.filter((c) => c.kind !== "sentence").map((c) => c.char))],
  };
}
