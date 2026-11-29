/**
 * Tiny stroke font for sheet headers / instructions.
 * Coordinates: baseline y=0, y up negative, x right. Cap height ≈ 1.
 */
import type { PageStroke } from "@/lib/ink/types";

type Poly = number[]; // flat [x,y,...]

const L = (...xy: number[]): Poly => xy;

const GLYPHS: Record<string, Poly[]> = {
  A: [L(0, 0, 0.35, -1, 0.7, 0), L(0.14, -0.38, 0.56, -0.38)],
  B: [
    L(0, 0, 0, -1, 0.38, -1, 0.52, -0.88, 0.52, -0.62, 0.38, -0.5, 0, -0.5),
    L(0.38, -0.5, 0.55, -0.38, 0.55, -0.12, 0.4, 0, 0, 0),
  ],
  C: [L(0.55, -0.85, 0.4, -1, 0.15, -1, 0, -0.8, 0, -0.2, 0.15, 0, 0.4, 0, 0.55, -0.15)],
  D: [L(0, 0, 0, -1, 0.32, -1, 0.55, -0.8, 0.55, -0.2, 0.32, 0, 0, 0)],
  E: [L(0.55, -1, 0, -1, 0, 0, 0.55, 0), L(0, -0.5, 0.42, -0.5)],
  F: [L(0.55, -1, 0, -1, 0, 0), L(0, -0.5, 0.42, -0.5)],
  G: [L(0.55, -0.85, 0.4, -1, 0.15, -1, 0, -0.8, 0, -0.2, 0.15, 0, 0.4, 0, 0.55, -0.2, 0.55, -0.45, 0.32, -0.45)],
  H: [L(0, 0, 0, -1), L(0.55, 0, 0.55, -1), L(0, -0.5, 0.55, -0.5)],
  I: [L(0.08, 0, 0.08, -1), L(0, -1, 0.16, -1), L(0, 0, 0.16, 0)],
  J: [L(0.4, -1, 0.4, -0.2, 0.3, 0, 0.1, 0, 0, -0.15)],
  K: [L(0, 0, 0, -1), L(0.55, -1, 0, -0.45), L(0.15, -0.55, 0.55, 0)],
  L: [L(0, -1, 0, 0, 0.5, 0)],
  M: [L(0, 0, 0, -1, 0.32, -0.45, 0.64, -1, 0.64, 0)],
  N: [L(0, 0, 0, -1, 0.55, 0, 0.55, -1)],
  O: [L(0.15, 0, 0, -0.2, 0, -0.8, 0.15, -1, 0.4, -1, 0.55, -0.8, 0.55, -0.2, 0.4, 0, 0.15, 0)],
  P: [L(0, 0, 0, -1, 0.35, -1, 0.52, -0.88, 0.52, -0.62, 0.35, -0.5, 0, -0.5)],
  Q: [L(0.15, 0, 0, -0.2, 0, -0.8, 0.15, -1, 0.4, -1, 0.55, -0.8, 0.55, -0.2, 0.4, 0, 0.15, 0), L(0.32, -0.25, 0.58, 0.08)],
  R: [L(0, 0, 0, -1, 0.35, -1, 0.52, -0.88, 0.52, -0.62, 0.35, -0.5, 0, -0.5), L(0.22, -0.5, 0.55, 0)],
  S: [L(0.5, -0.85, 0.35, -1, 0.12, -1, 0, -0.85, 0, -0.65, 0.12, -0.55, 0.4, -0.45, 0.52, -0.3, 0.52, -0.15, 0.4, 0, 0.12, 0, 0, -0.15)],
  T: [L(0, -1, 0.6, -1), L(0.3, -1, 0.3, 0)],
  U: [L(0, -1, 0, -0.25, 0.12, 0, 0.43, 0, 0.55, -0.25, 0.55, -1)],
  V: [L(0, -1, 0.28, 0, 0.56, -1)],
  W: [L(0, -1, 0.16, 0, 0.32, -0.55, 0.48, 0, 0.64, -1)],
  X: [L(0, -1, 0.55, 0), L(0.55, -1, 0, 0)],
  Y: [L(0, -1, 0.28, -0.45, 0.56, -1), L(0.28, -0.45, 0.28, 0)],
  Z: [L(0, -1, 0.55, -1, 0, 0, 0.55, 0)],
  "0": [L(0.12, 0, 0, -0.2, 0, -0.8, 0.12, -1, 0.38, -1, 0.5, -0.8, 0.5, -0.2, 0.38, 0, 0.12, 0)],
  "1": [L(0, -0.75, 0.18, -1, 0.18, 0)],
  "2": [L(0, -0.75, 0.12, -1, 0.35, -1, 0.48, -0.85, 0.48, -0.65, 0, 0, 0.5, 0)],
  "3": [L(0, -0.9, 0.15, -1, 0.35, -1, 0.48, -0.85, 0.48, -0.65, 0.3, -0.5, 0.48, -0.35, 0.48, -0.15, 0.35, 0, 0.12, 0, 0, -0.12)],
  "4": [L(0.4, 0, 0.4, -1, 0, -0.35, 0.55, -0.35)],
  "5": [L(0.48, -1, 0.05, -1, 0, -0.55, 0.3, -0.6, 0.48, -0.45, 0.48, -0.15, 0.32, 0, 0.1, 0)],
  "6": [L(0.45, -0.9, 0.25, -1, 0.08, -0.85, 0, -0.5, 0, -0.2, 0.12, 0, 0.35, 0, 0.48, -0.2, 0.48, -0.4, 0.35, -0.55, 0.12, -0.55, 0, -0.4)],
  "7": [L(0, -1, 0.5, -1, 0.15, 0)],
  "8": [
    L(0.12, -0.5, 0, -0.65, 0, -0.85, 0.12, -1, 0.38, -1, 0.5, -0.85, 0.5, -0.65, 0.38, -0.5, 0.12, -0.5),
    L(0.12, -0.5, 0, -0.35, 0, -0.15, 0.12, 0, 0.38, 0, 0.5, -0.15, 0.5, -0.35, 0.38, -0.5),
  ],
  "9": [L(0.48, -0.55, 0.48, -0.8, 0.35, -1, 0.12, -1, 0, -0.8, 0, -0.6, 0.12, -0.45, 0.35, -0.45, 0.48, -0.6, 0.4, -0.15, 0.25, 0, 0.08, 0)],
  " ": [],
  ".": [L(0.08, 0, 0.12, 0.02)],
  ",": [L(0.1, 0, 0.04, 0.22)],
  "-": [L(0.05, -0.4, 0.4, -0.4)],
  "/": [L(0.05, 0.05, 0.4, -1)],
  ":": [L(0.08, -0.7, 0.12, -0.68), L(0.08, -0.15, 0.12, -0.13)],
  "!": [L(0.1, -1, 0.1, -0.3), L(0.08, 0, 0.12, 0.02)],
  "?": [L(0, -0.75, 0.12, -1, 0.35, -1, 0.48, -0.85, 0.48, -0.65, 0.28, -0.45, 0.28, -0.3), L(0.26, 0, 0.3, 0.02)],
  "(": [L(0.28, -1, 0.1, -0.8, 0.1, -0.2, 0.28, 0)],
  ")": [L(0.05, -1, 0.23, -0.8, 0.23, -0.2, 0.05, 0)],
  "'": [L(0.08, -1, 0.08, -0.75)],
  '"': [L(0.05, -1, 0.05, -0.75), L(0.2, -1, 0.2, -0.75)],
  "+": [L(0.05, -0.4, 0.45, -0.4), L(0.25, -0.65, 0.25, -0.15)],
  "=": [L(0.05, -0.55, 0.45, -0.55), L(0.05, -0.3, 0.45, -0.3)],
  "&": [L(0.45, 0, 0.1, -0.35, 0.05, -0.55, 0.15, -0.75, 0.35, -0.75, 0.42, -0.55, 0.1, -0.25, 0.45, 0)],
  "@": [L(0.35, -0.35, 0.2, -0.5, 0.2, -0.25, 0.4, -0.25, 0.4, -0.55, 0.25, -0.75, 0.1, -0.55, 0.1, -0.25, 0.25, -0.1, 0.45, -0.25)],
  "%": [L(0.05, 0, 0.5, -1), L(0.1, -0.85, 0.05, -0.95, 0.18, -0.95, 0.12, -0.85, 0.1, -0.85), L(0.4, -0.1, 0.35, -0.2, 0.48, -0.2, 0.42, -0.1, 0.4, -0.1)],
};

const WIDTH: Record<string, number> = {};
for (const [ch, polys] of Object.entries(GLYPHS)) {
  let max = 0.35;
  for (const pl of polys) for (let i = 0; i < pl.length; i += 2) max = Math.max(max, pl[i]);
  WIDTH[ch] = ch === " " ? 0.35 : max + 0.18;
}

function polyToStroke(
  poly: Poly,
  ox: number,
  oy: number,
  scale: number,
  width: number,
  color: PageStroke["color"],
): PageStroke | null {
  if (poly.length < 4) return null;
  const points = [];
  for (let i = 0; i < poly.length; i += 2) {
    points.push({ x: ox + poly[i] * scale, y: oy + poly[i + 1] * scale });
  }
  return { points, width, color };
}

export function measureStrokeText(text: string, scale: number, tracking = 0.08): number {
  let w = 0;
  for (const ch of text.toUpperCase()) {
    w += (WIDTH[ch] ?? 0.55) * scale + tracking * scale;
  }
  return w;
}

/** Draw uppercase-friendly stroke text. Unknown glyphs become a small box. */
export function strokeText(
  text: string,
  x: number,
  baselineY: number,
  scale: number,
  color: PageStroke["color"],
  width = Math.max(1.1, scale * 0.09),
  tracking = 0.08,
): PageStroke[] {
  const strokes: PageStroke[] = [];
  let cursor = x;
  for (const raw of text) {
    const ch = raw.toUpperCase();
    const polys = GLYPHS[ch];
    if (!polys) {
      strokes.push({
        points: [
          { x: cursor, y: baselineY },
          { x: cursor + 0.4 * scale, y: baselineY },
          { x: cursor + 0.4 * scale, y: baselineY - scale },
          { x: cursor, y: baselineY - scale },
          { x: cursor, y: baselineY },
        ],
        width,
        color,
      });
      cursor += 0.55 * scale + tracking * scale;
      continue;
    }
    for (const poly of polys) {
      const s = polyToStroke(poly, cursor, baselineY, scale, width, color);
      if (s) strokes.push(s);
    }
    cursor += (WIDTH[ch] ?? 0.55) * scale + tracking * scale;
  }
  return strokes;
}

export function strokeTextLines(
  lines: string[],
  x: number,
  topBaseline: number,
  scale: number,
  lineGap: number,
  color: PageStroke["color"],
  width?: number,
): PageStroke[] {
  const out: PageStroke[] = [];
  lines.forEach((line, i) => {
    out.push(...strokeText(line, x, topBaseline + i * lineGap, scale, color, width));
  });
  return out;
}
