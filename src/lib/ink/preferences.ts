import {
  isPaperColorId,
  isPaperId,
  isPaperStyleId,
  joinPaperId,
  type PaperId,
} from "./types";
import {
  isPenSizeId,
  isPenToolId,
  PEN_SIZE_PRESETS,
  type PenSizeId,
  type PenToolId,
} from "./pens";
import { INK_COLORS, inkColorHex, normalizeHex, type InkColorId } from "./papers";
import { resolveSpacing, type SpacingFeelId } from "./spacing";

export { normalizeHex, hexToRgba } from "./papers";

/** Pen / ink / tip inferred from a GoodNotes sheet upload. */
export interface LearnedPenStyle {
  penTool: PenToolId;
  penSizeId: PenSizeId;
  penSizeMm: number;
  colorId: InkColorId | "custom";
  customColor?: string;
  /** Thin / thick stroke width relative to the median, read from fountain / brush pressure. */
  widthRange?: [number, number];
  learnedAt: string;
  strokeCount: number;
  confidence: "high" | "medium" | "low";
}

export interface CreatePreferences {
  handId?: string;
  paperId: PaperId;
  penTool: PenToolId;
  penSizeId: PenSizeId;
  penSizeMm?: number;
  headingSizeMm?: number;
  colorId: InkColorId | "custom";
  /** Hex like #1c1a17 when colorId is custom */
  customColor?: string;
  spacingFeel: SpacingFeelId;
  wordSpacingScale: number;
  letterSpacingBoost: number;
  naturalness: number;
  useLearnedSpacing: boolean;
  seed: number;
  /** Last pen style learned from a sheet upload (user can still override). */
  learnedPen?: LearnedPenStyle;
  /** Whether the active pen/ink settings currently match the last upload. */
  penSource?: "upload" | "manual";
}

export const DEFAULT_PREFERENCES: CreatePreferences = {
  paperId: "ruled-yellow",
  penTool: "ballpoint",
  penSizeId: "0.3",
  colorId: "black",
  spacingFeel: "natural",
  wordSpacingScale: 0.95,
  letterSpacingBoost: 0,
  naturalness: 1.12,
  useLearnedSpacing: true,
  seed: 1,
};

function isInkColorId(v: unknown): v is InkColorId {
  return typeof v === "string" && INK_COLORS.some((c) => c.id === v);
}

export function parsePreferences(raw: unknown): CreatePreferences {
  const base = { ...DEFAULT_PREFERENCES };
  if (!raw || typeof raw !== "object") return base;
  const o = raw as Record<string, unknown>;

  if (typeof o.handId === "string" && o.handId) base.handId = o.handId;
  if (isPaperId(o.paperId)) {
    base.paperId = o.paperId;
  } else if (isPaperStyleId(o.paperStyle) && isPaperColorId(o.paperColor)) {
    base.paperId = joinPaperId(o.paperStyle, o.paperColor);
  }
  if (isPenToolId(o.penTool)) base.penTool = o.penTool;
  if (isPenSizeId(o.penSizeId)) base.penSizeId = o.penSizeId;
  if (typeof o.penSizeMm === "number" && Number.isFinite(o.penSizeMm)) {
    base.penSizeMm = Math.min(2.5, Math.max(0.1, o.penSizeMm));
  }
  if (typeof o.headingSizeMm === "number" && Number.isFinite(o.headingSizeMm)) {
    base.headingSizeMm = Math.min(3, Math.max(0.1, o.headingSizeMm));
  }
  if (o.colorId === "custom") {
    base.colorId = "custom";
    const hex = normalizeHex(o.customColor);
    if (hex) base.customColor = hex;
  } else if (isInkColorId(o.colorId)) {
    base.colorId = o.colorId;
  }

  const spacing = resolveSpacing({
    spacingFeel: o.spacingFeel,
    wordSpacingScale: o.wordSpacingScale,
    letterSpacingBoost: o.letterSpacingBoost,
    naturalness: o.naturalness,
    useLearnedSpacing: o.useLearnedSpacing,
  });
  base.spacingFeel = spacing.feelId;
  base.wordSpacingScale = spacing.wordSpacingScale;
  base.letterSpacingBoost = spacing.letterSpacingBoost;
  base.naturalness = spacing.naturalness;
  base.useLearnedSpacing = spacing.useLearned;

  if (typeof o.seed === "number" && Number.isFinite(o.seed) && o.seed >= 1) {
    base.seed = Math.floor(o.seed);
  }

  if (o.learnedPen && typeof o.learnedPen === "object") {
    const lp = o.learnedPen as Record<string, unknown>;
    if (isPenToolId(lp.penTool) && isPenSizeId(lp.penSizeId) && typeof lp.learnedAt === "string") {
      const mm =
        typeof lp.penSizeMm === "number" && Number.isFinite(lp.penSizeMm)
          ? Math.min(2.5, Math.max(0.1, lp.penSizeMm))
          : PEN_SIZE_PRESETS.find((s) => s.id === lp.penSizeId)!.bodyWidthMm;
      const learned: LearnedPenStyle = {
        penTool: lp.penTool,
        penSizeId: lp.penSizeId,
        penSizeMm: mm,
        colorId: lp.colorId === "custom" || isInkColorId(lp.colorId) ? (lp.colorId as InkColorId | "custom") : "black",
        learnedAt: lp.learnedAt,
        strokeCount: typeof lp.strokeCount === "number" ? lp.strokeCount : 0,
        confidence:
          lp.confidence === "high" || lp.confidence === "low" || lp.confidence === "medium"
            ? lp.confidence
            : "medium",
      };
      {
        const hex = normalizeHex(lp.customColor);
        if (hex) {
          learned.customColor = hex;
          // Uploaded colours always keep their exact hex for faithful re-export.
          if (learned.colorId !== "custom" && inkColorHex(learned.colorId) !== hex) {
            learned.colorId = "custom";
          }
        }
      }
      const wr = lp.widthRange;
      if (
        Array.isArray(wr) &&
        wr.length === 2 &&
        wr.every((v) => typeof v === "number" && Number.isFinite(v)) &&
        wr[0] < wr[1]
      ) {
        learned.widthRange = [Math.max(0.2, wr[0]), Math.min(3, wr[1])];
      }
      base.learnedPen = learned;
    }
  }
  if (o.penSource === "upload" || o.penSource === "manual") base.penSource = o.penSource;

  return base;
}

/** Apply an inferred pen style onto preferences (paper / spacing untouched). */
export function applyLearnedPen(
  prefs: CreatePreferences,
  learned: LearnedPenStyle,
): CreatePreferences {
  const exactHex = normalizeHex(learned.customColor);
  // Keep every learned ink attribute (tool, tip, width range, confidence…).
  // Only the colour storage changes: exact GoodNotes hex when available.
  const learnedPen: LearnedPenStyle = exactHex
    ? { ...learned, colorId: "custom", customColor: exactHex }
    : { ...learned };

  return {
    ...prefs,
    penTool: learnedPen.penTool,
    penSizeId: learnedPen.penSizeId,
    penSizeMm: learnedPen.penSizeMm,
    colorId: exactHex ? "custom" : learnedPen.colorId,
    customColor: exactHex ?? undefined,
    learnedPen,
    penSource: "upload",
  };
}

/** Payload fragment for preview/generate APIs. */
export function preferencesToInkBody(prefs: CreatePreferences): Record<string, unknown> {
  const body: Record<string, unknown> = {
    paperId: prefs.paperId,
    penTool: prefs.penTool,
    penSizeId: prefs.penSizeId,
    colorId: prefs.colorId === "custom" ? "custom" : prefs.colorId,
    spacingFeel: prefs.spacingFeel,
    wordSpacingScale: prefs.wordSpacingScale,
    letterSpacingBoost: prefs.letterSpacingBoost,
    naturalness: prefs.naturalness,
    useLearnedSpacing: prefs.useLearnedSpacing,
    seed: prefs.seed,
  };
  if (prefs.penSizeMm != null) body.penSizeMm = prefs.penSizeMm;
  if (prefs.headingSizeMm != null) body.headingSizeMm = prefs.headingSizeMm;
  if (prefs.customColor) {
    body.customColor = prefs.customColor;
  }
  // Exact uploaded hex wins over a named palette id when both are present.
  if (prefs.customColor && prefs.colorId !== "custom") {
    body.colorId = "custom";
  }
  if (prefs.handId) body.handId = prefs.handId;
  if (prefs.learnedPen) body.learnedPen = prefs.learnedPen;
  if (prefs.penSource) body.penSource = prefs.penSource;
  return body;
}
