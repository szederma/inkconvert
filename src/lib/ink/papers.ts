import { PAPER_A4_RULED, type PaperId, PAPERS } from "./types";

export { PAPER_A4_RULED, PAPERS, type PaperId };

/** @deprecated Prefer {@link import("./pens").PEN_SIZE_PRESETS} + pen tools. Kept for legacy API bodies. */
export const PEN_PRESETS = [
  { id: "fine", label: "Fine · 0.2 mm", bodyWidthMm: 0.2, headingWidthMm: 0.55 },
  { id: "medium", label: "Medium · 0.3 mm", bodyWidthMm: 0.3, headingWidthMm: 0.7 },
  { id: "bold", label: "Bold · 0.45 mm", bodyWidthMm: 0.45, headingWidthMm: 0.95 },
] as const;

export type PenPresetId = (typeof PEN_PRESETS)[number]["id"];

function rgbaFromHex(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
    a: 1,
  };
}

/** Built-in swatches — rgba is derived from hex so codes stay exact. */
export const INK_COLORS = [
  { id: "black", label: "Black", hex: "#1e1b1b", rgba: rgbaFromHex("#1e1b1b") },
  { id: "blue", label: "Blue", hex: "#1f478e", rgba: rgbaFromHex("#1f478e") },
  { id: "navy", label: "Navy", hex: "#142959", rgba: rgbaFromHex("#142959") },
  { id: "graphite", label: "Graphite", hex: "#595c61", rgba: rgbaFromHex("#595c61") },
  { id: "teal", label: "Teal", hex: "#1a6b66", rgba: rgbaFromHex("#1a6b66") },
  { id: "burgundy", label: "Burgundy", hex: "#731f2e", rgba: rgbaFromHex("#731f2e") },
] as const;

export type InkColorId = (typeof INK_COLORS)[number]["id"];

export function inkColorHex(id: InkColorId): string {
  return INK_COLORS.find((c) => c.id === id)?.hex ?? "#1e1b1b";
}

export function normalizeHex(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim();
  const m = /^#?([0-9a-fA-F]{6})$/.exec(s);
  if (!m) return undefined;
  return `#${m[1]!.toLowerCase()}`;
}

/** Float RGB (0..1) → `#rrggbb` using the same 8-bit rounding GoodNotes colour pickers show. */
export function rgbaToHex(r: number, g: number, b: number): string {
  const ch = (v: number) =>
    Math.round(Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${ch(r)}${ch(g)}${ch(b)}`;
}

export function hexToRgba(hex: string, a = 1): { r: number; g: number; b: number; a: number } {
  const h = normalizeHex(hex) ?? "#1c1a17";
  const n = parseInt(h.slice(1), 16);
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
    a,
  };
}

/** Palette id only when the hex is byte-identical to a built-in swatch. */
export function inkColorIdForHex(hex: string): InkColorId | "custom" {
  const n = normalizeHex(hex);
  if (!n) return "custom";
  const hit = INK_COLORS.find((c) => c.hex.toLowerCase() === n);
  return hit?.id ?? "custom";
}
