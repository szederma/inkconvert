import { PAPER_COLORS, type PaperColorId } from "../types";
import type { PaperGeometry } from "./layout";

/** 0.5 pt in canvas units (pt × 11/6) — matches GoodNotes rule weight. */
const RULE_THICKNESS = 0.5 * (11 / 6);

function n(v: unknown, digits = 3): string {
  const x = typeof v === "number" && Number.isFinite(v) ? v : 0;
  return String(Math.round(x * 10 ** digits) / 10 ** digits);
}

function clamp01(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

function rgb(c: { r: number; g: number; b: number }): string {
  return `rgb(${Math.round(clamp01(c.r) * 255)},${Math.round(clamp01(c.g) * 255)},${Math.round(clamp01(c.b) * 255)})`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const val = Number.parseInt(full, 16);
  if (!Number.isFinite(val)) return { r: 0.969, g: 0.945, b: 0.863 };
  return { r: ((val >> 16) & 255) / 255, g: ((val >> 8) & 255) / 255, b: (val & 255) / 255 };
}

function paperFill(paper: PaperGeometry): { r: number; g: number; b: number } {
  const colorId: PaperColorId = paper.white ? "white" : "yellow";
  const swatch = PAPER_COLORS.find((c) => c.id === colorId)?.swatch ?? "#f7f1dc";
  return hexToRgb(swatch);
}

function ruleFill(paper: PaperGeometry): { r: number; g: number; b: number } {
  return paper.white ? hexToRgb("#c9cdd1") : hexToRgb("#c5c2b0");
}

/** Full selected paper: stock colour + ruling at the same coords as layout/export. */
export function drawPaper(paper: PaperGeometry): string[] {
  const out: string[] = [];
  const W = n(paper.width);
  const H = n(paper.height);
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="${rgb(paperFill(paper))}"/>`);

  const t = n(RULE_THICKNESS, 4);
  const lines: string[] = [];
  const hLine = (y: number) => lines.push(`M0 ${n(y)}H${W}`);
  const vLine = (x: number) => lines.push(`M${n(x)} 0V${H}`);

  if (paper.grid && paper.pitch > 1) {
    const off = paper.firstLineY % paper.pitch;
    for (let y = off; y < paper.height; y += paper.pitch) hLine(y + RULE_THICKNESS / 2);
    for (let x = off; x < paper.width; x += paper.pitch) vLine(x + RULE_THICKNESS / 2);
  } else {
    const count = Math.max(0, Math.min(1000, Math.floor(Number(paper.lineCount) || 0)));
    for (let i = 0; i < count; i++) hLine(paper.firstLineY + i * paper.pitch);
  }
  if (lines.length) {
    out.push(
      `<path d="${lines.join("")}" fill="none" stroke="${rgb(ruleFill(paper))}" stroke-width="${t}"` +
        ` style="stroke-width:max(var(--rule-min, 0), ${t})" shape-rendering="crispEdges"/>`,
    );
  }
  return out;
}

/** Paper stock + ruling only — used while typed text waits for handwriting. */
export function renderBlankPaperSvg(paper: PaperGeometry): string {
  const W = n(paper.width);
  const H = n(paper.height);
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" shape-rendering="geometricPrecision">`,
  ];
  for (const el of drawPaper(paper)) parts.push(el);
  parts.push("</svg>");
  return parts.join("");
}
