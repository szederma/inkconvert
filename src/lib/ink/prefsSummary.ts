import { INK_COLORS, inkColorHex } from "./papers";
import { PEN_TOOLS } from "./pens";
import type { CreatePreferences } from "./preferences";
import { PAPERS } from "./types";
import { SPACING_FEELS } from "./spacing";

export function summarizePreferences(prefs: CreatePreferences): string[] {
  const tool = PEN_TOOLS.find((t) => t.id === prefs.penTool)?.label ?? prefs.penTool;
  const paper = PAPERS[prefs.paperId]?.label ?? prefs.paperId;
  const tip = `${(prefs.penSizeMm ?? 0.3).toFixed(2)} mm`;
  const color =
    prefs.colorId === "custom"
      ? prefs.customColor ?? "Custom"
      : (INK_COLORS.find((c) => c.id === prefs.colorId)?.label ?? prefs.colorId);
  const spacing =
    prefs.spacingFeel === "custom"
      ? "Custom spacing"
      : (SPACING_FEELS.find((s) => s.id === prefs.spacingFeel)?.label ?? "Natural");

  return [paper, `${tool} · ${tip}`, String(color), spacing];
}

export function preferenceInkHex(prefs: CreatePreferences): string {
  if (prefs.colorId === "custom") return prefs.customColor ?? "#1e1b1b";
  return inkColorHex(prefs.colorId);
}
