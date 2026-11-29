/**
 * GoodNotes-style pen tools and tip sizes (mm).
 * Resolved settings feed both preview and generate so they stay identical.
 */
import { INK_COLORS, hexToRgba, normalizeHex, type InkColorId } from "./papers";
import { resolveSpacing, type ResolvedSpacing, type SpacingFeelId } from "./spacing";
import type { Rgba } from "./types";

export type { SpacingFeelId } from "./spacing";
export { SPACING_FEELS, spacingPresetById } from "./spacing";

export type PenToolId = "ballpoint" | "fountain" | "fineliner" | "brush";

export const PEN_TOOLS = [
  {
    id: "ballpoint" as const,
    label: "Ballpoint",
    description: "Even ink · clean edges",
    widthMode: "uniform" as const,
    widthJitter: 0,
    opacity: 1,
  },
  {
    id: "fountain" as const,
    label: "Fountain pen",
    description: "Nib thickens on downstrokes",
    widthMode: "expressive" as const,
    widthJitter: 0.22,
    opacity: 1,
  },
  {
    id: "fineliner" as const,
    label: "Fineliner",
    description: "Precise constant tip",
    widthMode: "uniform" as const,
    widthJitter: 0,
    opacity: 1,
  },
  {
    id: "brush" as const,
    label: "Brush pen",
    description: "Expressive · variable width",
    widthMode: "expressive" as const,
    widthJitter: 0.38,
    opacity: 0.94,
  },
] as const;

export type PenTool = (typeof PEN_TOOLS)[number];

/** Common GoodNotes tip sizes. */
export const PEN_SIZE_PRESETS = [
  { id: "0.2", label: "0.2 mm", bodyWidthMm: 0.2 },
  { id: "0.3", label: "0.3 mm", bodyWidthMm: 0.3 },
  { id: "0.4", label: "0.4 mm", bodyWidthMm: 0.4 },
  { id: "0.5", label: "0.5 mm", bodyWidthMm: 0.5 },
  { id: "0.7", label: "0.7 mm", bodyWidthMm: 0.7 },
  { id: "1.0", label: "1.0 mm", bodyWidthMm: 1.0 },
] as const;

export type PenSizeId = (typeof PEN_SIZE_PRESETS)[number]["id"];

export interface ResolvedPen {
  toolId: PenToolId;
  sizeId: PenSizeId;
  bodyWidthMm: number;
  headingWidthMm: number;
  widthMode: "uniform" | "expressive";
  widthJitter: number;
  /** Thin / thick multipliers from the uploaded pen, when the same expressive tool is selected. */
  widthRange?: [number, number];
  color: Rgba;
  colorId: InkColorId | "custom";
  customColor?: string;
  spacing: ResolvedSpacing;
  /** @deprecated use spacing.feelId */
  spacingFeel: SpacingFeelId;
  wordSpacingScale: number;
  letterSpacingBoost: number;
}

export function isPenToolId(v: unknown): v is PenToolId {
  return typeof v === "string" && PEN_TOOLS.some((t) => t.id === v);
}

export function isPenSizeId(v: unknown): v is PenSizeId {
  return typeof v === "string" && PEN_SIZE_PRESETS.some((s) => s.id === v);
}

function clampMm(mm: number): number {
  if (!Number.isFinite(mm)) return 0.3;
  return Math.min(2.5, Math.max(0.1, Math.round(mm * 100) / 100));
}

function learnedWidthRange(raw: unknown, toolId: PenToolId): [number, number] | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const lp = raw as { penTool?: unknown; widthRange?: unknown };
  if (lp.penTool !== toolId || !Array.isArray(lp.widthRange)) return undefined;
  const [thin, thick] = lp.widthRange.map(Number);
  if (!Number.isFinite(thin) || !Number.isFinite(thick) || !(thin! < thick!)) return undefined;
  return [Math.min(0.95, Math.max(0.2, thin!)), Math.max(1.05, Math.min(3, thick!))];
}

/**
 * Resolve pen settings from a request body.
 * Accepts new fields (penTool, penSizeMm / sizeId) and legacy Fine/Medium/Bold `penId`.
 */
export function resolvePen(body: Record<string, unknown>): ResolvedPen {
  const toolId: PenToolId = isPenToolId(body.penTool) ? body.penTool : "ballpoint";
  // Legacy size presets mapped onto mm.
  const legacy = String(body.penId ?? "");
  let bodyMm =
    legacy === "fine" ? 0.2 : legacy === "bold" ? 0.45 : legacy === "medium" ? 0.3 : NaN;

  if (typeof body.penSizeMm === "number" || typeof body.penSizeMm === "string") {
    bodyMm = clampMm(Number(body.penSizeMm));
  } else if (isPenSizeId(body.penSizeId)) {
    bodyMm = PEN_SIZE_PRESETS.find((s) => s.id === body.penSizeId)!.bodyWidthMm;
  } else if (!Number.isFinite(bodyMm)) {
    bodyMm = 0.3;
  } else {
    bodyMm = clampMm(bodyMm);
  }

  let headingMm =
    typeof body.headingSizeMm === "number" || typeof body.headingSizeMm === "string"
      ? clampMm(Number(body.headingSizeMm))
      : clampMm(bodyMm * 1.75);

  const tool = PEN_TOOLS.find((t) => t.id === toolId)!;
  // Fineliner defaults slightly thinner feel if user left medium size.
  if (toolId === "fineliner" && body.penSizeMm == null && body.penSizeId == null && !legacy) {
    bodyMm = 0.2;
    headingMm = 0.4;
  }

  const sizeId =
    (PEN_SIZE_PRESETS.find((s) => Math.abs(s.bodyWidthMm - bodyMm) < 0.001)?.id as PenSizeId | undefined) ??
    ("0.3" as PenSizeId);

  const customHex = normalizeHex(body.customColor);
  let colorId: InkColorId | "custom" = "black";
  let colorBase: Rgba = INK_COLORS.find((c) => c.id === "black")!.rgba;
  let customColor: string | undefined;

  // Exact hex from an upload / custom picker always wins over a named palette id.
  if (customHex) {
    colorId = "custom";
    customColor = customHex;
    colorBase = hexToRgba(customHex);
  } else if (body.colorId === "custom") {
    colorId = "custom";
    customColor = "#1c1a17";
    colorBase = hexToRgba(customColor);
  } else if (typeof body.colorId === "string" && INK_COLORS.some((c) => c.id === body.colorId)) {
    colorId = body.colorId as InkColorId;
    colorBase = INK_COLORS.find((c) => c.id === colorId)!.rgba;
  }

  const color: Rgba = { ...colorBase, a: colorBase.a * tool.opacity };
  const spacing = resolveSpacing(body);
  const widthRange = tool.widthMode === "expressive" ? learnedWidthRange(body.learnedPen, toolId) : undefined;

  return {
    toolId,
    sizeId,
    bodyWidthMm: bodyMm,
    headingWidthMm: headingMm,
    widthMode: tool.widthMode,
    widthJitter: tool.widthJitter,
    ...(widthRange ? { widthRange } : {}),
    color,
    colorId,
    customColor,
    spacing,
    spacingFeel: spacing.feelId,
    wordSpacingScale: spacing.wordSpacingScale,
    letterSpacingBoost: spacing.letterSpacingBoost,
  };
}
