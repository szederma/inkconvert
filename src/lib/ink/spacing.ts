/**
 * Professional spacing controls for a personal, natural handwriting look.
 * Presets seed the fine sliders; Custom keeps whatever the user dials in.
 */

export type SpacingFeelId = "tight" | "natural" | "loose" | "match" | "custom";

export interface SpacingPreset {
  id: SpacingFeelId;
  label: string;
  description: string;
  /** Multiplier on learned / default word gap. */
  wordSpacingScale: number;
  /**
   * Extra letter gap in glyph units (added to learned letterSpacing).
   * Negative pulls letters closer.
   */
  letterSpacingBoost: number;
  /**
   * 0 = steadier / more geometric · 1 = default natural · 1.6 = lively handwritten.
   * Scales layout jitter + path noise.
   */
  naturalness: number;
  /** Prefer enrollment-learned word/letter metrics when present. */
  useLearned: boolean;
}

export const SPACING_FEELS: SpacingPreset[] = [
  {
    id: "tight",
    label: "Tight",
    description: "Closer letters & words",
    wordSpacingScale: 0.78,
    letterSpacingBoost: -0.08,
    naturalness: 0.95,
    useLearned: true,
  },
  {
    id: "natural",
    label: "Natural",
    description: "Balanced notebook rhythm",
    wordSpacingScale: 0.95,
    letterSpacingBoost: 0,
    naturalness: 1.12,
    useLearned: true,
  },
  {
    id: "loose",
    label: "Loose",
    description: "Airier, more open lines",
    wordSpacingScale: 1.18,
    letterSpacingBoost: 0.035,
    naturalness: 1.15,
    useLearned: true,
  },
  {
    id: "match",
    label: "Match my hand",
    description: "Trust your sheet’s spacing & slant",
    wordSpacingScale: 1,
    letterSpacingBoost: 0,
    naturalness: 1.2,
    useLearned: true,
  },
];

export interface ResolvedSpacing {
  feelId: SpacingFeelId;
  wordSpacingScale: number;
  letterSpacingBoost: number;
  naturalness: number;
  useLearned: boolean;
}

export function isSpacingFeelId(v: unknown): v is SpacingFeelId {
  return v === "tight" || v === "natural" || v === "loose" || v === "match" || v === "custom";
}

function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

function legacyFeel(id: string): SpacingFeelId {
  if (id === "compact") return "tight";
  if (id === "airy") return "loose";
  if (isSpacingFeelId(id)) return id;
  return "natural";
}

/** Resolve spacing from request / preferences body. */
export function resolveSpacing(body: Record<string, unknown>): ResolvedSpacing {
  const rawFeel = typeof body.spacingFeel === "string" ? body.spacingFeel : "natural";
  let feelId = legacyFeel(rawFeel);

  const preset = SPACING_FEELS.find((s) => s.id === feelId);

  let wordSpacingScale =
    typeof body.wordSpacingScale === "number"
      ? clamp(body.wordSpacingScale, 0.55, 1.6)
      : (preset?.wordSpacingScale ?? 0.95);

  let letterSpacingBoost =
    typeof body.letterSpacingBoost === "number"
      ? clamp(body.letterSpacingBoost, -0.28, 0.14)
      : (preset?.letterSpacingBoost ?? 0);

  let naturalness =
    typeof body.naturalness === "number"
      ? clamp(body.naturalness, 0, 1.8)
      : (preset?.naturalness ?? 1);

  let useLearned =
    typeof body.useLearnedSpacing === "boolean"
      ? body.useLearnedSpacing
      : (preset?.useLearned ?? true);

  // If fine values diverge from the named preset, treat as custom.
  if (feelId !== "custom" && preset) {
    const drifted =
      Math.abs(wordSpacingScale - preset.wordSpacingScale) > 0.02 ||
      Math.abs(letterSpacingBoost - preset.letterSpacingBoost) > 0.008 ||
      Math.abs(naturalness - preset.naturalness) > 0.05;
    if (drifted && (body.wordSpacingScale != null || body.letterSpacingBoost != null || body.naturalness != null)) {
      feelId = "custom";
    }
  }

  if (feelId === "custom") {
    // keep dialed values
  } else if (preset) {
    // Named preset without overrides: lock to preset (unless body explicitly set fields).
    if (body.wordSpacingScale == null) wordSpacingScale = preset.wordSpacingScale;
    if (body.letterSpacingBoost == null) letterSpacingBoost = preset.letterSpacingBoost;
    if (body.naturalness == null) naturalness = preset.naturalness;
    if (body.useLearnedSpacing == null) useLearned = preset.useLearned;
  }

  return { feelId, wordSpacingScale, letterSpacingBoost, naturalness, useLearned };
}

export function spacingPresetById(id: SpacingFeelId): SpacingPreset | undefined {
  return SPACING_FEELS.find((s) => s.id === id);
}
