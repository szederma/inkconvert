/**
 * Shared preview/generate pipeline so both paths use identical layout options.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { layoutOptionsFromMetrics, parseHandMetrics } from "@/lib/enrollment/handMetrics";
import { estimateStyleFromGlyphs, mergeHandMetrics } from "@/lib/enrollment/styleMetrics";
import { layoutText, type LayoutOptions, type LayoutResult } from "@/lib/ink/layout/layout";
import { resolvePen, type ResolvedPen } from "@/lib/ink/pens";
import { parseSegmentSeeds, type SegmentSeed } from "@/lib/ink/segmentSeeds";
import { PAPERS, type Glyph, type PaperId, isPaperId } from "@/lib/ink/types";

export const MAX_TEXT_LEN = 20000;

export interface InkJobInput {
  text: string;
  handId: string;
  paperId: PaperId;
  pen: ResolvedPen;
  seed: number;
  segmentSeeds: SegmentSeed[];
}

export interface InkJobReady extends InkJobInput {
  glyphs: Glyph[];
  metrics: ReturnType<typeof parseHandMetrics>;
}

export function parseInkJobBody(body: Record<string, unknown>): {
  text: string;
  handId: string;
  paperId: PaperId;
  pen: ResolvedPen;
  seed: number;
  segmentSeeds: SegmentSeed[];
  pageIndex: number;
} {
  const text = String(body.text ?? "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .slice(0, MAX_TEXT_LEN);
  const handId = String(body.handId ?? "");
  const paperId: PaperId = isPaperId(body.paperId) ? body.paperId : "ruled-yellow";
  const pen = resolvePen(body);
  const seed = Number(body.seed ?? 1) || 1;
  const segmentSeeds = parseSegmentSeeds(body.segmentSeeds);
  const pageIndex = Math.max(0, Number(body.pageIndex ?? 0) || 0);
  return { text, handId, paperId, pen, seed, segmentSeeds, pageIndex };
}

export function paperGeometry(paperId: PaperId) {
  const paper = PAPERS[paperId];
  return {
    width: paper.width,
    height: paper.height,
    pitch: paper.pitch,
    firstLineY: paper.firstLineY,
    lineCount: paper.lineCount,
    marginLeft: paper.marginLeft,
    marginRight: paper.marginRight,
    white: paper.white,
    grid: paper.grid,
    file: paper.file,
  };
}

export function buildLayoutOptions(
  pen: ResolvedPen,
  paperId: PaperId,
  seed: number,
  metrics: ReturnType<typeof parseHandMetrics>,
  segmentSeeds: SegmentSeed[] = [],
): LayoutOptions {
  const learned = layoutOptionsFromMetrics(metrics);
  const sp = pen.spacing;
  const n = Math.max(0.55, sp.naturalness);

  let letterSpacing = sp.useLearned ? (learned.letterSpacing ?? 0) : 0;
  // Allow strongly negative boosts so letters can sit close / slightly overlap like real handwriting.
  letterSpacing = Math.max(-0.28, Math.min(0.18, letterSpacing + sp.letterSpacingBoost));

  const wordSpacing = sp.useLearned ? learned.wordSpacing : undefined;
  const useStyle = sp.useLearned;

  return {
    paper: paperGeometry(paperId),
    bodyWidthMm: pen.bodyWidthMm,
    headingWidthMm: pen.headingWidthMm,
    color: pen.color,
    seed,
    segmentSeeds: segmentSeeds.length ? segmentSeeds : undefined,
    letterSpacing,
    wordSpacing,
    wordSpacingScale: sp.wordSpacingScale,
    penWidthMode: pen.widthMode,
    penWidthJitter: pen.widthJitter,
    penWidthRange: pen.widthRange,
    // Lean is already in enrolled strokes — shearing again makes letters look geometric.
    slant: undefined,
    sizeJitter: useStyle ? learned.sizeJitter : undefined,
    tremor: useStyle ? learned.tremor : undefined,
    baselineWobble: useStyle ? learned.baselineWobble : 0.012,
    // Real samples stay dominant; only light anti-stamp motion.
    jitter: {
      baseline: (useStyle ? 0.014 : 0.028) * n,
      scale: (useStyle ? 0.016 : 0.04) * n + (useStyle ? (learned.sizeJitter ?? 0) * 0.2 : 0),
      rotationDeg: (useStyle ? 0.55 : 1.8) * n,
      spacing: (useStyle ? 0.016 : 0.028) * n,
      lineDrift: (useStyle ? 0.012 : 0.024) * n + (useStyle ? (learned.baselineWobble ?? 0) * 0.35 : 0),
      pathNoise: useStyle
        ? 0.0035 * Math.max(0.55, n) + (learned.tremor ?? 0) * 0.12
        : 0.012 * Math.max(0.55, n),
    },
  };
}

export async function loadHandForJob(
  supabase: SupabaseClient,
  userId: string,
  handId: string,
): Promise<
  | { ok: true; metrics: ReturnType<typeof parseHandMetrics>; glyphs: Glyph[] }
  | { ok: false; status: number; error: string }
> {
  const { data: hand } = await supabase
    .from("hands")
    .select("id, status, metrics")
    .eq("id", handId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!hand) {
    return { ok: false, status: 404, error: "That handwriting profile wasn’t found. Refresh and try again." };
  }
  if (hand.status !== "ready") {
    return { ok: false, status: 403, error: "Finish handwriting setup first." };
  }

  const { data: rows } = await supabase
    .from("glyphs")
    .select("char_key, variant_index, advance, strokes")
    .eq("hand_id", handId)
    .eq("user_id", userId);

  const glyphs: Glyph[] = (rows ?? []).map((r) => ({
    char: String(r.char_key).normalize("NFC"),
    variant: r.variant_index as number,
    advance: Number(r.advance),
    strokes: r.strokes as Glyph["strokes"],
  }));

  if (!glyphs.length) {
    return {
      ok: false,
      status: 400,
      error: "No handwriting samples yet. Fill the character sheet and upload it first.",
    };
  }

  const stored = parseHandMetrics(hand.metrics);
  // Re-estimate only when style is missing (fast path for warm previews).
  // Clamp any persisted values so older inflated metrics can’t scribble again.
  const needsStyle =
    stored.slant == null || stored.tremor == null || stored.sizeJitter == null || stored.baselineWobble == null;
  const raw = needsStyle ? mergeHandMetrics(stored, estimateStyleFromGlyphs(glyphs)) : stored;
  const clamp = (v: number | undefined, lo: number, hi: number) =>
    v == null ? undefined : Math.min(hi, Math.max(lo, v));
  const metrics = {
    ...raw,
    slant: clamp(raw.slant, -0.18, 0.22),
    tremor: clamp(raw.tremor, 0.002, 0.016),
    sizeJitter: clamp(raw.sizeJitter, 0.012, 0.08),
    baselineWobble: clamp(raw.baselineWobble, 0.004, 0.028),
  };

  return { ok: true, metrics, glyphs };
}

export function runInkLayout(
  text: string,
  glyphs: Glyph[],
  pen: ResolvedPen,
  paperId: PaperId,
  seed: number,
  metrics: ReturnType<typeof parseHandMetrics>,
  segmentSeeds: SegmentSeed[] = [],
  extra: Pick<LayoutOptions, "trackCaret"> = {},
): LayoutResult {
  return layoutText(text, glyphs, {
    ...buildLayoutOptions(pen, paperId, seed, metrics, segmentSeeds),
    ...extra,
  });
}
