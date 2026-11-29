/**
 * Vector PDF export: the selected paper (embedded from the GoodNotes template's own PDF, so ruling
 * matches exactly) with the handwriting drawn as smooth vector curves on top.
 */
import {
  LineCapStyle,
  LineJoinStyle,
  PDFDocument,
  PDFName,
  PDFNumber,
  type PDFOperator,
  type PDFPage,
  appendBezierCurve,
  closePath,
  concatTransformationMatrix,
  fill,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setFillingColor,
  setGraphicsState,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingColor,
  stroke,
} from "pdf-lib";
import { entryData, readZip } from "../goodnotes/zip";
import type { PaperGeometry } from "../layout/layout";
import type { DocumentContent, PageStroke, Rgba } from "../types";

/** GoodNotes canvas units → PDF points. */
const PT_PER_UNIT = 6 / 11;

type Pt = { x: number; y: number };

function finite(n: number) {
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
}

/** First PDF attachment inside a GoodNotes template — the paper background. */
export function paperPdfFromTemplate(template: Uint8Array): Uint8Array | null {
  try {
    const zip = readZip(template);
    for (const e of zip.entries) {
      if (!e.name.startsWith("attachments/")) continue;
      const data = entryData(e);
      if (data.length > 4 && data[0] === 0x25 && data[1] === 0x50 && data[2] === 0x44 && data[3] === 0x46) {
        return data;
      }
    }
  } catch {
    /* fall back to vector paper */
  }
  return null;
}

const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Mid-point quadratic path — same idea as GoodNotes `polylineToGeometry`, so PDF ink
 * keeps the enrolled tremor instead of washing it out with Catmull-Rom cubics.
 * Each quadratic is lifted to a cubic for pdf-lib (control points coinciding).
 */
function inkPath(points: Pt[]): PDFOperator[] {
  const ops: PDFOperator[] = [moveTo(finite(points[0]!.x), finite(points[0]!.y))];
  if (points.length === 1) return ops;
  if (points.length === 2) {
    ops.push(lineTo(finite(points[1]!.x), finite(points[1]!.y)));
    return ops;
  }
  // Convert GoodNotes-style midpoint quads → cubic Béziers (identical curve).
  // Quad (P0, C, P1) ≡ cubic (P0, P0+2/3(C-P0), P1+2/3(C-P1), P1).
  const quadToCubic = (p0: Pt, c: Pt, p1: Pt) =>
    appendBezierCurve(
      finite(p0.x + (2 / 3) * (c.x - p0.x)),
      finite(p0.y + (2 / 3) * (c.y - p0.y)),
      finite(p1.x + (2 / 3) * (c.x - p1.x)),
      finite(p1.y + (2 / 3) * (c.y - p1.y)),
      finite(p1.x),
      finite(p1.y),
    );

  let cur = mid(points[0]!, points[1]!);
  ops.push(quadToCubic(points[0]!, mid(points[0]!, cur), cur));
  for (let i = 1; i < points.length - 1; i++) {
    const next = mid(points[i]!, points[i + 1]!);
    ops.push(quadToCubic(cur, points[i]!, next));
    cur = next;
  }
  const last = points[points.length - 1]!;
  ops.push(quadToCubic(cur, mid(cur, last), last));
  return ops;
}

/** Closed circle path (four Bézier quarter arcs). */
function circlePath(c: Pt, r: number): PDFOperator[] {
  const k = 0.5523 * r;
  return [
    moveTo(finite(c.x + r), finite(c.y)),
    appendBezierCurve(finite(c.x + r), finite(c.y + k), finite(c.x + k), finite(c.y + r), finite(c.x), finite(c.y + r)),
    appendBezierCurve(finite(c.x - k), finite(c.y + r), finite(c.x - r), finite(c.y + k), finite(c.x - r), finite(c.y)),
    appendBezierCurve(finite(c.x - r), finite(c.y - k), finite(c.x - k), finite(c.y - r), finite(c.x), finite(c.y - r)),
    appendBezierCurve(finite(c.x + k), finite(c.y - r), finite(c.x + r), finite(c.y - k), finite(c.x + r), finite(c.y)),
    closePath(),
  ];
}

/**
 * Variable-width stroke as a filled ribbon (fountain / brush pens) — one compact shape per stroke
 * instead of hundreds of tiny segments.
 */
function ribbonPath(points: Pt[], widths: number[]): PDFOperator[] {
  const n = points.length;
  const left: Pt[] = [];
  const right: Pt[] = [];
  const segNormal = (a: Pt, b: Pt) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: -dy / len, y: dx / len };
  };
  for (let i = 0; i < n; i++) {
    const nPrev = i > 0 ? segNormal(points[i - 1]!, points[i]!) : null;
    const nNext = i < n - 1 ? segNormal(points[i]!, points[i + 1]!) : null;
    let nx = (nPrev?.x ?? 0) + (nNext?.x ?? 0);
    let ny = (nPrev?.y ?? 0) + (nNext?.y ?? 0);
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    // Miter correction, capped so sharp turns don't spike.
    const ref = nNext ?? nPrev!;
    const miter = 1 / Math.max(0.5, nx * ref.x + ny * ref.y);
    const half = (Math.max(0.05, widths[i]!) / 2) * miter;
    const p = points[i]!;
    left.push({ x: p.x + nx * half, y: p.y + ny * half });
    right.push({ x: p.x - nx * half, y: p.y - ny * half });
  }
  const outline = [...left, ...right.reverse()];
  // Caps are filled on their own: in one path their opposite winding would punch holes.
  return [
    ...inkPath(outline),
    closePath(),
    fill(),
    ...circlePath(points[0]!, Math.max(0.05, widths[0]!) / 2),
    fill(),
    ...circlePath(points[n - 1]!, Math.max(0.05, widths[n - 1]!) / 2),
    fill(),
  ];
}

function color(c: Rgba) {
  const clamp = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
  return rgb(clamp(c.r), clamp(c.g), clamp(c.b));
}

/** Registers (once per alpha) an ExtGState for translucent ink and returns its name. */
function alphaState(page: PDFPage, alpha: number, cache: Map<string, string>): string | null {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 100) / 100;
  if (a >= 0.999) return null;
  const key = a.toFixed(2);
  const hit = cache.get(key);
  if (hit) return hit;
  const name = `InkA${key.replace(".", "")}`;
  const gs = page.doc.context.obj({ Type: "ExtGState", CA: PDFNumber.of(a), ca: PDFNumber.of(a) });
  page.node.setExtGState(PDFName.of(name), page.doc.context.register(gs));
  cache.set(key, name);
  return name;
}

function inkOperators(page: PDFPage, strokes: readonly PageStroke[]): PDFOperator[] {
  const ops: PDFOperator[] = [setLineCap(LineCapStyle.Round), setLineJoin(LineJoinStyle.Round)];
  const alphaCache = new Map<string, string>();
  for (const s of strokes) {
    const pts = s.points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (!pts.length) continue;
    const c = color(s.color);
    const gs = alphaState(page, s.color.a, alphaCache);
    ops.push(pushGraphicsState());
    if (gs) ops.push(setGraphicsState(gs));

    const widths = s.widths && s.widths.length === s.points.length ? s.widths : null;
    // Overlapping caps would darken translucent ink, so only opaque ink uses ribbons.
    if (widths && pts.length === s.points.length && pts.length >= 2 && !gs) {
      ops.push(setFillingColor(c), ...ribbonPath(pts, widths));
    } else {
      const line = pts.length === 1 ? [pts[0]!, { x: pts[0]!.x + 0.01, y: pts[0]!.y }] : pts;
      const w = widths ? widths.reduce((a, b) => a + b, 0) / widths.length : s.width;
      ops.push(setStrokingColor(c), setLineWidth(finite(Math.max(0.05, w))), ...inkPath(line), stroke());
    }
    ops.push(popGraphicsState());
  }
  return ops;
}

/** Vector paper (used only if the template has no embedded paper PDF). */
function drawVectorPaper(page: PDFPage, paper: PaperGeometry) {
  const { width, height } = page.getSize();
  page.drawRectangle({
    x: 0,
    y: 0,
    width,
    height,
    color: paper.white ? rgb(1, 1, 1) : rgb(0.969, 0.945, 0.863),
  });
  const ruleColor = paper.white ? rgb(0.79, 0.8, 0.82) : rgb(0.77, 0.76, 0.69);
  const t = 0.5;
  const y = (canvasY: number) => height - canvasY * PT_PER_UNIT;
  if (paper.grid && paper.pitch > 1) {
    const off = paper.firstLineY % paper.pitch;
    for (let cy = off; cy < paper.height; cy += paper.pitch) {
      page.drawLine({ start: { x: 0, y: y(cy) }, end: { x: width, y: y(cy) }, thickness: t, color: ruleColor });
    }
    for (let cx = off; cx < paper.width; cx += paper.pitch) {
      const x = cx * PT_PER_UNIT;
      page.drawLine({ start: { x, y: 0 }, end: { x, y: height }, thickness: t, color: ruleColor });
    }
  } else {
    for (let i = 0; i < paper.lineCount; i++) {
      const ly = y(paper.firstLineY + i * paper.pitch);
      page.drawLine({ start: { x: 0, y: ly }, end: { x: width, y: ly }, thickness: t, color: ruleColor });
    }
  }
}

export async function writeInkPdf(
  doc: DocumentContent,
  paper: PaperGeometry,
  opts: { paperPdf?: Uint8Array | null; title?: string } = {},
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const now = new Date();
  pdf.setTitle(opts.title ?? "InkConvert notes");
  pdf.setAuthor("InkConvert");
  pdf.setCreator("InkConvert");
  pdf.setProducer("InkConvert");
  pdf.setCreationDate(now);
  pdf.setModificationDate(now);

  const pageW = paper.width * PT_PER_UNIT;
  const pageH = paper.height * PT_PER_UNIT;

  let background: Awaited<ReturnType<PDFDocument["embedPage"]>> | null = null;
  if (opts.paperPdf) {
    try {
      const [embedded] = await pdf.embedPdf(opts.paperPdf, [0]);
      background = embedded ?? null;
    } catch {
      background = null;
    }
  }

  const pages = doc.pages.length ? doc.pages : [{ strokes: [] }];
  for (const content of pages) {
    const page = pdf.addPage([pageW, pageH]);
    if (background) page.drawPage(background, { x: 0, y: 0, width: pageW, height: pageH });
    else drawVectorPaper(page, paper);

    // Canvas space (origin top-left, y down) → PDF space.
    page.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(PT_PER_UNIT, 0, 0, -PT_PER_UNIT, 0, pageH),
      ...inkOperators(page, content.strokes),
      popGraphicsState(),
    );
  }

  return pdf.save({ useObjectStreams: true });
}
