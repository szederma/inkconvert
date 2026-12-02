import type { DocumentContent, Rgba } from "../types";
import { geometryToSvgPath, polylineToGeometry } from "../goodnotes/stroke";
import type { PaperGeometry } from "./layout";
import { drawPaper } from "./blankPaperSvg";

export { renderBlankPaperSvg } from "./blankPaperSvg";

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

/**
 * `--ink-min` / `--rule-min` are set by the viewer (user units for ~1 screen px) so hairline pens
 * stay visible on small screens. Browsers without CSS max() ignore the style and use the attribute.
 */
function strokeAttrs(c: Rgba, width: number): string {
  const w = n(width, 4);
  return (
    ` fill="none" stroke="${rgb(c)}"` +
    ` stroke-opacity="${n(clamp01(c.a))}" stroke-width="${w}"` +
    ` style="stroke-width:max(var(--ink-min, 0), ${w})"` +
    ` stroke-linecap="round" stroke-linejoin="round"`
  );
}

type Pt = { x: number; y: number };

/** Left / right edges of a variable-width stroke (same construction as the PDF ribbon). */
function ribbonEdges(points: readonly Pt[], widths: readonly number[]): Pt[] {
  const count = points.length;
  const left: Pt[] = [];
  const right: Pt[] = [];
  const segNormal = (a: Pt, b: Pt) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: -dy / len, y: dx / len };
  };
  for (let i = 0; i < count; i++) {
    const nPrev = i > 0 ? segNormal(points[i - 1]!, points[i]!) : null;
    const nNext = i < count - 1 ? segNormal(points[i]!, points[i + 1]!) : null;
    let nx = (nPrev?.x ?? 0) + (nNext?.x ?? 0);
    let ny = (nPrev?.y ?? 0) + (nNext?.y ?? 0);
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    const ref = nNext ?? nPrev!;
    const miter = 1 / Math.max(0.5, nx * ref.x + ny * ref.y);
    const half = (Math.max(0.05, widths[i]!) / 2) * miter;
    const p = points[i]!;
    left.push({ x: p.x + nx * half, y: p.y + ny * half });
    right.push({ x: p.x - nx * half, y: p.y - ny * half });
  }
  return [...left, ...right.reverse()];
}

/** Closed outline smoothed with midpoint quadratics, like GoodNotes curves. */
function smoothClosedPath(outline: readonly Pt[]): string {
  const m = outline.length;
  if (m < 3) return "";
  const mid = (a: Pt, b: Pt) => `${n((a.x + b.x) / 2)} ${n((a.y + b.y) / 2)}`;
  let d = `M${mid(outline[m - 1]!, outline[0]!)}`;
  for (let i = 0; i < m; i++) {
    const p = outline[i]!;
    d += `Q${n(p.x)} ${n(p.y)} ${mid(p, outline[(i + 1) % m]!)}`;
  }
  return `${d}Z`;
}

function circleD(p: Pt, r: number): string {
  const rr = n(Math.max(0.025, r), 4);
  return `M${n(p.x - r)} ${n(p.y)}a${rr} ${rr} 0 1 0 ${n(2 * r, 4)} 0a${rr} ${rr} 0 1 0 ${n(-2 * r, 4)} 0Z`;
}

/**
 * Fountain / brush stroke: filled ribbon whose edges follow the per-point widths, so thick
 * downstrokes and hairline upstrokes show on screen as they will in GoodNotes / PDF.
 * Drawn opaque inside a group so translucent ink doesn't darken where caps overlap.
 */
function ribbonSvg(pts: readonly Pt[], widths: readonly number[], c: Rgba, centerline: string): string {
  const body = smoothClosedPath(ribbonEdges(pts, widths));
  const caps =
    circleD(pts[0]!, Math.max(0.05, widths[0]!) / 2) +
    circleD(pts[pts.length - 1]!, Math.max(0.05, widths[widths.length - 1]!) / 2);
  const fill = rgb(c);
  const alpha = clamp01(c.a);
  return (
    `<g${alpha < 0.999 ? ` opacity="${n(alpha)}"` : ""}>` +
    // Caps are separate paths: in the body path their opposite winding would punch holes.
    `<path d="${body}" fill="${fill}"/><path d="${caps}" fill="${fill}"/>` +
    // Hairline floor: thin nib strokes stay visible when the page is shown small.
    `<path d="${centerline}" fill="none" stroke="${fill}" stroke-width="0"` +
    ` style="stroke-width:var(--ink-min, 0)" stroke-linecap="round" stroke-linejoin="round"/>` +
    `</g>`
  );
}

/**
 * Self-contained page SVG: selected paper template (colour + ruling) + ink.
 * viewBox-only sizing so the client can scale crisply (inline SVG or object).
 */
export function renderPreviewSvg(doc: DocumentContent, pageIndex: number, paper: PaperGeometry): string {
  const W = n(paper.width);
  const H = n(paper.height);
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" shape-rendering="geometricPrecision">`,
  ];
  for (const el of drawPaper(paper)) parts.push(el);

  const page = doc?.pages?.[pageIndex];
  if (page) {
    for (const s of page.strokes) {
      if (!s?.points?.length) continue;
      const pts =
        s.points.length === 1
          ? [s.points[0]!, { x: s.points[0]!.x + 0.01, y: s.points[0]!.y }]
          : s.points;
      const c: Rgba = s.color ?? { r: 0, g: 0, b: 0, a: 1 };

      let d = "";
      try {
        d = geometryToSvgPath(polylineToGeometry(pts, s.width));
      } catch {
        d = `M${pts.map((p) => `${n(p.x)} ${n(p.y)}`).join(" L")}`;
      }
      if (!d) continue;

      const widths = s.widths && s.widths.length === s.points.length && pts.length >= 2 ? s.widths : null;
      if (widths) {
        parts.push(ribbonSvg(pts, widths, c, d));
      } else {
        parts.push(`<path d="${d}"${strokeAttrs(c, s.width)}/>`);
      }
    }
  }

  parts.push("</svg>");
  return parts.join("");
}
