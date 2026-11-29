import { readFile } from "fs/promises";
import path from "path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFName, PDFString, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import {
  FULL_SHEET_SPEC_KEY,
  SHEET_SPEC_KEY,
  customSheetCells,
  encodeFullSheetSpec,
  encodeSheetSpec,
  type CustomSheetSpec,
} from "./sheetSpec";
import {
  SHEET_LAYOUT,
  CANVAS_TO_PDF,
  SHEET_INSTRUCTION_PAGES,
  allSheetCells,
  sheetCellMetrics,
  sheetCellWidth,
  sheetColX,
  pageCountForLanguages,
  type SheetCell,
} from "./charset";
import { normalizeLanguageIds, type LanguageId, LANGUAGES } from "./languages";
import { SAMPLE_COUNTS, SHEET_LAYOUT_VERSION } from "./sheetPlan";

async function embedSheetFonts(doc: PDFDocument) {
  doc.registerFontkit(fontkit);
  const dir = path.join(process.cwd(), "assets", "fonts");
  const [regularBytes, boldBytes] = await Promise.all([
    readFile(path.join(dir, "DejaVuSans.ttf")),
    readFile(path.join(dir, "DejaVuSans-Bold.ttf")),
  ]);
  return {
    regular: await doc.embedFont(regularBytes, { subset: true }),
    bold: await doc.embedFont(boldBytes, { subset: true }),
  };
}

const S = CANVAS_TO_PDF;
const pdfX = (x: number) => x * S;
const pdfY = (y: number) => SHEET_LAYOUT.height * S - y * S;
const pdfW = (w: number) => w * S;
const pdfH = (h: number) => h * S;

const paper = rgb(0.97, 0.96, 0.94);
const ink = rgb(0.14, 0.13, 0.12);
const muted = rgb(0.4, 0.38, 0.35);
const faint = rgb(0.62, 0.6, 0.56);
const line = rgb(0.74, 0.72, 0.68);
const accent = rgb(0.16, 0.32, 0.48);
const labelBand = rgb(0.945, 0.935, 0.915);
const writeFill = rgb(1, 0.998, 0.992);
const sampleBand = rgb(0.915, 0.93, 0.95);
const bannerFill = rgb(0.91, 0.9, 0.88);
/** Soft “example ink” — not real writing; shows placement only. */
const exampleInk = rgb(0.28, 0.42, 0.58);
const good = rgb(0.18, 0.48, 0.32);
const bad = rgb(0.62, 0.28, 0.24);

function pageSize() {
  return { width: SHEET_LAYOUT.width * S, height: SHEET_LAYOUT.height * S };
}

function drawFiducials(page: PDFPage) {
  const m = 18;
  const arms = 9;
  const pts = [
    [m, m],
    [SHEET_LAYOUT.width - m, m],
    [m, SHEET_LAYOUT.height - m],
    [SHEET_LAYOUT.width - m, SHEET_LAYOUT.height - m],
  ] as const;
  for (const [cx, cy] of pts) {
    page.drawLine({
      start: { x: pdfX(cx - arms), y: pdfY(cy) },
      end: { x: pdfX(cx + arms), y: pdfY(cy) },
      thickness: 1.05,
      color: ink,
    });
    page.drawLine({
      start: { x: pdfX(cx), y: pdfY(cy - arms) },
      end: { x: pdfX(cx), y: pdfY(cy + arms) },
      thickness: 1.05,
      color: ink,
    });
  }
}

function drawFooter(page: PDFPage, font: PDFFont, pageIndex: number, pageCount: number) {
  const { width } = pageSize();
  page.drawText("Printed guides stay when you erase  ·  write only inside the white boxes", {
    x: pdfX(SHEET_LAYOUT.marginX),
    y: 16,
    size: 7,
    font,
    color: faint,
  });
  page.drawText(`${pageIndex + 1} / ${pageCount}`, {
    x: width - 50,
    y: 16,
    size: 8,
    font,
    color: muted,
  });
}

function drawGuides(page: PDFPage, cell: SheetCell) {
  const m = sheetCellMetrics(cell);
  // Cap height (top dashed) — uppercase / ascenders (A, b, d, l…)
  page.drawLine({
    start: { x: pdfX(cell.x + 12), y: pdfY(m.capY) },
    end: { x: pdfX(cell.x + cell.w - 12), y: pdfY(m.capY) },
    thickness: 0.4,
    color: faint,
    dashArray: [3, 2.5],
  });
  // x-height (middle dashed) — top of lowercase body (a, e, n, o…)
  page.drawLine({
    start: { x: pdfX(cell.x + 12), y: pdfY(m.xHeightY) },
    end: { x: pdfX(cell.x + cell.w - 12), y: pdfY(m.xHeightY) },
    thickness: 0.4,
    color: faint,
    dashArray: [3, 2.5],
  });
  // Baseline (solid) — sit every letter here
  page.drawLine({
    start: { x: pdfX(cell.x + 12), y: pdfY(m.baselineY) },
    end: { x: pdfX(cell.x + cell.w - 12), y: pdfY(m.baselineY) },
    thickness: 0.9,
    color: line,
  });
  page.drawLine({
    start: { x: pdfX(cell.x + m.leftInset), y: pdfY(cell.y + 10) },
    end: { x: pdfX(cell.x + m.leftInset), y: pdfY(cell.y + cell.h - 10) },
    thickness: 0.35,
    color: faint,
    dashArray: [2.5, 2],
  });
}

/** Font size so lowercase body tops near x-height, or capitals near cap line. */
function sizeToGuide(
  cell: Pick<SheetCell, "y" | "h">,
  kind: "lower" | "upper",
): number {
  const m = sheetCellMetrics(cell);
  if (kind === "upper") {
    // Cap height ≈ 0.72 × font size in DejaVu
    return ((m.baselineY - m.capY) * S) / 0.72;
  }
  // x-height ≈ 0.48 × font size
  return ((m.baselineY - m.xHeightY) * S) / 0.48;
}

function drawSectionBanner(
  page: PDFPage,
  fonts: { regular: PDFFont; bold: PDFFont },
  cell: SheetCell,
) {
  if (!cell.sectionStart) return;
  const h = SHEET_LAYOUT.sectionHeaderH;
  const gap = SHEET_LAYOUT.sectionGap;
  const y = cell.labelY - gap - h;
  const usable = SHEET_LAYOUT.width - SHEET_LAYOUT.marginX * 2;

  page.drawRectangle({
    x: pdfX(SHEET_LAYOUT.marginX),
    y: pdfY(y + h),
    width: pdfW(usable),
    height: pdfH(h),
    color: bannerFill,
  });
  page.drawText(cell.groupLabel, {
    x: pdfX(SHEET_LAYOUT.marginX + 10),
    y: pdfY(y + h * 0.68),
    size: 9,
    font: fonts.bold,
    color: accent,
    maxWidth: pdfW(usable) - 20,
  });
}

function drawGlyphCell(page: PDFPage, fonts: { regular: PDFFont; bold: PDFFont }, cell: SheetCell) {
  drawSectionBanner(page, fonts, cell);

  const labelH =
    cell.kind === "sentence" ? SHEET_LAYOUT.sentenceLabelH : SHEET_LAYOUT.labelHeight;
  const isRepeat = cell.variantIndex > 0;

  // Label band
  page.drawRectangle({
    x: pdfX(cell.x),
    y: pdfY(cell.labelY + labelH),
    width: pdfW(cell.w),
    height: pdfH(labelH),
    color: isRepeat ? sampleBand : labelBand,
    borderColor: line,
    borderWidth: 0.75,
  });

  if (cell.kind === "sentence") {
    page.drawText("Copy naturally — we learn your word & letter spacing", {
      x: pdfX(cell.x + 10),
      y: pdfY(cell.labelY + 12),
      size: 7.5,
      font: fonts.regular,
      color: faint,
    });
    const prompt = cell.prompt ?? "";
    const shown = prompt.length > 72 ? `${prompt.slice(0, 69)}…` : prompt;
    page.drawText(shown, {
      x: pdfX(cell.x + 10),
      y: pdfY(cell.labelY + labelH - 14),
      size: 11.5,
      font: fonts.bold,
      color: accent,
      maxWidth: pdfW(cell.w) - 20,
    });
  } else {
    // Compact sample badge top-right (never overlaps the glyph)
    const total = cell.sampleTotal;
    if (total > 1) {
      const badge = `${cell.variantIndex + 1}/${total}`;
      const bw = fonts.regular.widthOfTextAtSize(badge, 7);
      page.drawText(badge, {
        x: pdfX(cell.x + cell.w) - bw - 6,
        y: pdfY(cell.labelY + 11),
        size: 7,
        font: fonts.regular,
        color: faint,
      });
    }

    // Sized so accents on capitals (Í, Ő) stay inside the band instead of reaching the box above.
    const fontSize = cell.char.length > 2 ? 10.5 : cell.char.length > 1 ? 12 : 12.5;
    const textWidth = fonts.bold.widthOfTextAtSize(cell.char, fontSize);
    page.drawText(cell.char, {
      x: pdfX(cell.x) + (pdfW(cell.w) - textWidth) / 2,
      y: pdfY(cell.labelY + labelH * 0.74),
      size: fontSize,
      font: fonts.bold,
      color: accent,
    });
  }

  // Write box — directly under label, no overlap
  page.drawRectangle({
    x: pdfX(cell.x),
    y: pdfY(cell.y + cell.h),
    width: pdfW(cell.w),
    height: pdfH(cell.h),
    color: writeFill,
    borderColor: ink,
    borderWidth: 1.2,
  });
  drawGuides(page, cell);
}

function makeDemoCell(
  x: number,
  labelY: number,
  w: number,
  h: number,
  char: string,
  kind: SheetCell["kind"],
  sampleTotal = 3,
): SheetCell {
  const labelH = kind === "sentence" ? SHEET_LAYOUT.sentenceLabelH : SHEET_LAYOUT.labelHeight;
  return {
    index: -1,
    page: 0,
    x,
    y: labelY + labelH,
    w,
    h,
    labelY,
    char,
    variantIndex: 0,
    sampleTotal,
    kind,
    groupId: "demo",
    groupLabel: "demo",
  };
}

/** Draw a demo box shell (label + write area + guides). */
function drawDemoShell(
  page: PDFPage,
  fonts: { regular: PDFFont; bold: PDFFont },
  cell: SheetCell,
  opts?: { badge?: string; labelNote?: string },
) {
  const labelH =
    cell.kind === "sentence" ? SHEET_LAYOUT.sentenceLabelH : SHEET_LAYOUT.labelHeight;
  page.drawRectangle({
    x: pdfX(cell.x),
    y: pdfY(cell.labelY + labelH),
    width: pdfW(cell.w),
    height: pdfH(labelH),
    color: labelBand,
    borderColor: line,
    borderWidth: 0.8,
  });
  if (cell.kind === "sentence") {
    page.drawText(opts?.labelNote ?? "Copy this sentence", {
      x: pdfX(cell.x + 8),
      y: pdfY(cell.labelY + 12),
      size: 7,
      font: fonts.regular,
      color: faint,
    });
    page.drawText(cell.prompt ?? cell.char, {
      x: pdfX(cell.x + 8),
      y: pdfY(cell.labelY + labelH - 13),
      size: 11,
      font: fonts.bold,
      color: accent,
      maxWidth: pdfW(cell.w) - 16,
    });
  } else {
    const fontSize = cell.char.length > 1 ? 12 : 12.5;
    const tw = fonts.bold.widthOfTextAtSize(cell.char, fontSize);
    page.drawText(cell.char, {
      x: pdfX(cell.x) + (pdfW(cell.w) - tw) / 2,
      y: pdfY(cell.labelY + labelH * 0.74),
      size: fontSize,
      font: fonts.bold,
      color: accent,
    });
    const badge = opts?.badge ?? (cell.sampleTotal > 1 ? `1/${cell.sampleTotal}` : "");
    if (badge) {
      const bw = fonts.regular.widthOfTextAtSize(badge, 7);
      page.drawText(badge, {
        x: pdfX(cell.x + cell.w) - bw - 6,
        y: pdfY(cell.labelY + 11),
        size: 7,
        font: fonts.regular,
        color: faint,
      });
    }
  }
  page.drawRectangle({
    x: pdfX(cell.x),
    y: pdfY(cell.y + cell.h),
    width: pdfW(cell.w),
    height: pdfH(cell.h),
    color: writeFill,
    borderColor: ink,
    borderWidth: 1.15,
  });
  drawGuides(page, cell);
}

/**
 * Place example “ink” on the baseline so users see how to fill the box.
 * Size is chosen to match x-height (lowercase) or cap height (uppercase).
 */
function drawExampleInk(
  page: PDFPage,
  font: PDFFont,
  cell: SheetCell,
  text: string,
  opts?: {
    guide?: "lower" | "upper";
    size?: number;
    /** Canvas Y offset upward from baseline (wrong placement demo). */
    lift?: number;
    color?: ReturnType<typeof rgb>;
    opacity?: number;
    xPad?: number;
  },
) {
  const m = sheetCellMetrics(cell);
  const guide = opts?.guide ?? (/[A-Z]/.test(text[0] ?? "") ? "upper" : "lower");
  const size = opts?.size ?? sizeToGuide(cell, guide);
  const lift = opts?.lift ?? 0;
  const color = opts?.color ?? exampleInk;
  const opacity = opts?.opacity ?? 0.55;
  const xPad = opts?.xPad ?? m.leftInset + 6;
  page.drawText(text, {
    x: pdfX(cell.x + xPad),
    y: pdfY(m.baselineY - lift),
    size,
    font,
    color,
    opacity,
  });
}

function drawInstructionPage(
  page: PDFPage,
  fonts: { regular: PDFFont; bold: PDFFont },
  langs: LanguageId[],
  pageCount: number,
  cellCount: number,
) {
  const { width, height } = pageSize();
  page.drawRectangle({ x: 0, y: 0, width, height, color: paper });
  drawFiducials(page);

  const left = pdfX(SHEET_LAYOUT.marginX);
  const contentW = width - left * 2;
  /** Vertical cursor in canvas units from top — one flow, no overlaps. */
  let cy = 44;
  const gap = (n: number) => {
    cy += n;
  };
  const drawHeading = (text: string, size = 12) => {
    page.drawText(text, {
      x: left,
      y: pdfY(cy + size * 0.85),
      size,
      font: fonts.bold,
      color: ink,
    });
    gap(size + 8);
  };
  const drawMuted = (text: string, size = 9) => {
    page.drawText(text, {
      x: left,
      y: pdfY(cy + size * 0.85),
      size,
      font: fonts.regular,
      color: muted,
      maxWidth: contentW,
    });
    gap(size + 6);
  };

  page.drawText("InkConvert", {
    x: left,
    y: pdfY(cy + 22),
    size: 24,
    font: fonts.bold,
    color: ink,
  });
  gap(28);
  page.drawText("Handwriting sheet — how to fill it out", {
    x: left,
    y: pdfY(cy + 11),
    size: 12,
    font: fonts.regular,
    color: accent,
  });
  gap(18);
  page.drawLine({
    start: { x: left, y: pdfY(cy) },
    end: { x: left + contentW, y: pdfY(cy) },
    thickness: 0.85,
    color: line,
  });
  gap(14);

  const langLine = langs.map((id) => LANGUAGES[id].label).join(" · ");
  drawMuted(
    `${langLine}  ·  letters, accents, punctuation & pairs ${SAMPLE_COUNTS.core}×  ·  shared accents once`,
    9,
  );
  gap(6);

  drawHeading("Quick steps");
  const steps = [
    "Write with your normal pen — only inside the white boxes.",
    `Match the top band (${SAMPLE_COUNTS.core}×). Rows are 3 | 3 | 3 — compact boxes, samples stay together.`,
    "Sit letters on the baseline; write at normal note size (boxes are compact on purpose).",
    "When done: Share → .goodnotes (not PDF) → upload in the app.",
  ];
  for (let i = 0; i < steps.length; i++) {
    const n = String(i + 1);
    const rowY = cy + 10;
    page.drawCircle({ x: left + 7, y: pdfY(rowY - 3), size: 7, color: accent });
    const nw = fonts.bold.widthOfTextAtSize(n, 8);
    page.drawText(n, {
      x: left + 7 - nw / 2,
      y: pdfY(rowY),
      size: 8,
      font: fonts.bold,
      color: writeFill,
    });
    page.drawText(steps[i]!, {
      x: left + 20,
      y: pdfY(rowY),
      size: 9.5,
      font: fonts.regular,
      color: muted,
      maxWidth: contentW - 24,
    });
    gap(18);
  }
  gap(8);

  // —— Guide lines: accurate lower vs upper ——
  drawHeading("Guide lines (what each line means)");
  drawMuted(
    "Solid = baseline. Lower dashed = x-height (top of a, e, n…). Upper dashed = cap height (top of A, H, and tall letters like b, d, l).",
    8.5,
  );
  gap(4);

  const guideBoxW = 220;
  const guideBoxH = SHEET_LAYOUT.writeHeight + 8;
  const guideLabelH = SHEET_LAYOUT.labelHeight;
  const guideBlockH = guideLabelH + guideBoxH;
  const lowerCell = makeDemoCell(
    SHEET_LAYOUT.marginX,
    cy,
    guideBoxW,
    guideBoxH,
    "a",
    "glyph",
    3,
  );
  drawDemoShell(page, fonts, lowerCell, { badge: "1/3" });
  drawExampleInk(page, fonts.regular, lowerCell, "a", { guide: "lower" });

  const upperCell = makeDemoCell(
    SHEET_LAYOUT.marginX + guideBoxW + 20,
    cy,
    guideBoxW,
    guideBoxH,
    "A",
    "glyph",
    3,
  );
  drawDemoShell(page, fonts, upperCell, { badge: "1/3" });
  drawExampleInk(page, fonts.regular, upperCell, "A", { guide: "upper" });

  // Legend to the right — stacked so labels never cover each other
  const mL = sheetCellMetrics(lowerCell);
  const legendLeft = SHEET_LAYOUT.marginX + guideBoxW * 2 + 28;
  const legendPdfX = pdfX(legendLeft);
  const legendItems: { lineY: number; title: string; body: string }[] = [
    { lineY: mL.capY, title: "1 · Upper dashed", body: "Cap height — top of A, H, b, d, l" },
    { lineY: mL.xHeightY, title: "2 · Lower dashed", body: "x-height — top of a, e, n, o, u" },
    { lineY: mL.baselineY, title: "3 · Solid line", body: "Baseline — rest every letter here" },
  ];
  let legendCy = lowerCell.labelY + 8;
  for (const item of legendItems) {
    // Leader from guide line to legend row
    page.drawLine({
      start: { x: pdfX(upperCell.x + upperCell.w + 2), y: pdfY(item.lineY) },
      end: { x: legendPdfX - 4, y: pdfY(legendCy + 4) },
      thickness: 0.55,
      color: faint,
    });
    page.drawText(item.title, {
      x: legendPdfX,
      y: pdfY(legendCy + 8),
      size: 8.5,
      font: fonts.bold,
      color: accent,
    });
    page.drawText(item.body, {
      x: legendPdfX,
      y: pdfY(legendCy + 20),
      size: 7.5,
      font: fonts.regular,
      color: muted,
      maxWidth: width - legendPdfX - left,
    });
    legendCy += 36;
  }

  // Captions under the two guide boxes
  page.drawText("Lowercase → up to x-height", {
    x: pdfX(lowerCell.x),
    y: pdfY(lowerCell.y + lowerCell.h + 12),
    size: 8,
    font: fonts.bold,
    color: good,
  });
  page.drawText("Uppercase → up to cap height", {
    x: pdfX(upperCell.x),
    y: pdfY(upperCell.y + upperCell.h + 12),
    size: 8,
    font: fonts.bold,
    color: good,
  });

  gap(guideBlockH + 28);

  // —— More examples ——
  drawHeading("More examples");
  drawMuted("Blue = demo only. On later pages, write with your own pen.", 8);

  const demoW = 168;
  const demoH = SHEET_LAYOUT.writeHeight + 6;
  const demoGapX = 20;
  const demoLabelH = SHEET_LAYOUT.labelHeight;
  const pairCell = makeDemoCell(
    SHEET_LAYOUT.marginX,
    cy,
    demoW,
    demoH,
    "th",
    "pair",
    3,
  );
  drawDemoShell(page, fonts, pairCell, { badge: "1/3" });
  drawExampleInk(page, fonts.regular, pairCell, "th", { guide: "lower", size: sizeToGuide(pairCell, "lower") * 0.92 });
  page.drawText("Pair — one unit, also 3×", {
    x: pdfX(pairCell.x),
    y: pdfY(pairCell.y + pairCell.h + 12),
    size: 8,
    font: fonts.regular,
    color: muted,
  });

  const punctCell = makeDemoCell(
    SHEET_LAYOUT.marginX + demoW + demoGapX,
    cy,
    demoW,
    demoH,
    "!",
    "glyph",
    3,
  );
  drawDemoShell(page, fonts, punctCell, { badge: "1/3" });
  drawExampleInk(page, fonts.regular, punctCell, "!", {
    guide: "upper",
    size: sizeToGuide(punctCell, "upper") * 0.9,
  });
  page.drawText("Punctuation — also 3×", {
    x: pdfX(punctCell.x),
    y: pdfY(punctCell.y + punctCell.h + 12),
    size: 8,
    font: fonts.regular,
    color: muted,
  });

  const tallCell = makeDemoCell(
    SHEET_LAYOUT.marginX + 2 * (demoW + demoGapX),
    cy,
    demoW,
    demoH,
    "h",
    "glyph",
    3,
  );
  drawDemoShell(page, fonts, tallCell, { badge: "1/3" });
  // Ascender: body to x-height, stem to cap — use upper size so stem reaches cap
  drawExampleInk(page, fonts.regular, tallCell, "h", { guide: "upper" });
  page.drawText("Tall letter — stem to cap line", {
    x: pdfX(tallCell.x),
    y: pdfY(tallCell.y + tallCell.h + 12),
    size: 8,
    font: fonts.regular,
    color: muted,
  });

  gap(demoLabelH + demoH + 26);

  // Sentence
  drawHeading("Sentence line (learns your spacing rhythm)");
  drawMuted("Leave normal gaps between words. We measure those gaps and reuse them when generating.", 8);
  const sentH = SHEET_LAYOUT.sentenceWriteH;
  const sentCell = makeDemoCell(
    SHEET_LAYOUT.marginX,
    cy,
    SHEET_LAYOUT.width - SHEET_LAYOUT.marginX * 2,
    sentH,
    "__sentence__",
    "sentence",
    1,
  );
  sentCell.prompt = "The quick brown fox";
  drawDemoShell(page, fonts, sentCell);
  drawExampleInk(page, fonts.regular, sentCell, "The quick brown fox", {
    guide: "lower",
    size: sizeToGuide(sentCell, "lower") * 0.85,
    opacity: 0.5,
  });
  gap(SHEET_LAYOUT.sentenceLabelH + sentH + 20);

  // Do / Don't — single row with reserved caption space
  drawHeading("Do  /  Don’t");
  const cmpW = 200;
  const cmpH = SHEET_LAYOUT.writeHeight + 6;
  const goodCell = makeDemoCell(SHEET_LAYOUT.marginX, cy, cmpW, cmpH, "n", "glyph", 3);
  drawDemoShell(page, fonts, goodCell, { badge: "2/3" });
  drawExampleInk(page, fonts.regular, goodCell, "n", { guide: "lower" });
  page.drawText("DO — on baseline, up to x-height", {
    x: pdfX(goodCell.x),
    y: pdfY(goodCell.y + goodCell.h + 12),
    size: 8.5,
    font: fonts.bold,
    color: good,
  });

  const badCell = makeDemoCell(
    SHEET_LAYOUT.marginX + cmpW + 40,
    cy,
    cmpW,
    cmpH,
    "n",
    "glyph",
    3,
  );
  drawDemoShell(page, fonts, badCell, { badge: "2/3" });
  drawExampleInk(page, fonts.regular, badCell, "n", {
    guide: "lower",
    size: sizeToGuide(badCell, "lower") * 0.55,
    lift: 28,
    color: bad,
    opacity: 0.45,
  });
  const bm = sheetCellMetrics(badCell);
  page.drawLine({
    start: { x: pdfX(badCell.x + 30), y: pdfY(bm.baselineY - 42) },
    end: { x: pdfX(badCell.x + badCell.w - 30), y: pdfY(bm.baselineY - 8) },
    thickness: 1.3,
    color: bad,
    opacity: 0.65,
  });
  page.drawText("DON’T — floating or wrong size", {
    x: pdfX(badCell.x),
    y: pdfY(badCell.y + badCell.h + 12),
    size: 8.5,
    font: fonts.bold,
    color: bad,
  });

  page.drawText(
    `${pageCount} pages  ·  ${cellCount} boxes  ·  page 1 = guide  ·  write from page 2`,
    {
      x: left,
      y: 36,
      size: 8.5,
      font: fonts.regular,
      color: faint,
    },
  );
  drawFooter(page, fonts.regular, 0, pageCount);
}

function drawGridPage(
  page: PDFPage,
  fonts: { regular: PDFFont; bold: PDFFont },
  pageIndex: number,
  pageCount: number,
  cells: SheetCell[],
  subtitle = "9 narrow boxes as 3 | 3 | 3  ·  write at normal size  ·  sit on the baseline",
) {
  const { width, height } = pageSize();
  page.drawRectangle({ x: 0, y: 0, width, height, color: paper });
  drawFiducials(page);

  const left = pdfX(SHEET_LAYOUT.marginX);
  page.drawText("InkConvert", {
    x: left,
    y: height - 28,
    size: 11,
    font: fonts.bold,
    color: ink,
  });
  page.drawText(subtitle, {
    x: left + fonts.bold.widthOfTextAtSize("InkConvert", 11) + 12,
    y: height - 28,
    size: 8,
    font: fonts.regular,
    color: muted,
  });
  page.drawLine({
    start: { x: left, y: height - 38 },
    end: { x: width - left, y: height - 38 },
    thickness: 0.65,
    color: line,
  });

  // Faint dividers between groups of 3
  const cellW = sheetCellWidth();
  const gridTop = SHEET_LAYOUT.marginTop - 4;
  const gridBottom = SHEET_LAYOUT.height - SHEET_LAYOUT.marginBottom + 4;
  const groupCount = Math.ceil(SHEET_LAYOUT.cols / SHEET_LAYOUT.groupCols);
  for (let g = 1; g < groupCount; g++) {
    const midX =
      sheetColX(g * SHEET_LAYOUT.groupCols - 1, cellW) +
      cellW +
      SHEET_LAYOUT.midGutter / 2;
    page.drawLine({
      start: { x: pdfX(midX), y: pdfY(gridTop) },
      end: { x: pdfX(midX), y: pdfY(gridBottom) },
      thickness: 0.5,
      color: faint,
      dashArray: [2, 3],
    });
  }

  for (const cell of cells) {
    drawGlyphCell(page, fonts, cell);
  }

  drawFooter(page, fonts.regular, pageIndex, pageCount);
}

/** One PDF per notebook page — paper background only (visible in GoodNotes, not erasable). */
export async function buildSheetPagePdfs(langsInput: LanguageId[] = ["en"]): Promise<Uint8Array[]> {
  const langs = normalizeLanguageIds(langsInput);
  const cells = allSheetCells(langs);
  const pageCount = pageCountForLanguages(langs);
  const orderedChars = [...new Set(cells.filter((c) => c.kind !== "sentence").map((c) => c.char))];
  const byPage = new Map<number, SheetCell[]>();
  for (const cell of cells) {
    const list = byPage.get(cell.page) ?? [];
    list.push(cell);
    byPage.set(cell.page, list);
  }

  const pdfs: Uint8Array[] = [];
  for (let i = 0; i < pageCount; i++) {
    const doc = await PDFDocument.create();
    doc.catalog.set(
      PDFName.of(FULL_SHEET_SPEC_KEY),
      PDFString.of(
        encodeFullSheetSpec({ v: 1, langs, pages: pageCount, chars: orderedChars, layout: SHEET_LAYOUT_VERSION }),
      ),
    );
    const fonts = await embedSheetFonts(doc);
    const { width, height } = pageSize();
    const page = doc.addPage([width, height]);

    if (i < SHEET_INSTRUCTION_PAGES) {
      drawInstructionPage(page, fonts, langs, pageCount, cells.length);
    } else {
      drawGridPage(page, fonts, i, pageCount, byPage.get(i) ?? []);
    }
    pdfs.push(await doc.save({ useObjectStreams: false }));
  }
  return pdfs;
}

/** Pages for a "selected letters" sheet. Each page carries the spec so uploads self-identify. */
export async function buildCustomSheetPagePdfs(spec: CustomSheetSpec): Promise<Uint8Array[]> {
  const cells = customSheetCells(spec);
  const pageCount = Math.max(1, ...cells.map((c) => c.page + 1));
  const byPage = new Map<number, SheetCell[]>();
  for (const cell of cells) {
    const list = byPage.get(cell.page) ?? [];
    list.push(cell);
    byPage.set(cell.page, list);
  }
  const encoded = encodeSheetSpec(spec);
  const subtitle = `Selected letters (${spec.chars.length})  ·  ${
    spec.replace ? "replaces your current samples" : "adds to your samples"
  }  ·  write inside the white boxes`;

  const pdfs: Uint8Array[] = [];
  for (let i = 0; i < pageCount; i++) {
    const doc = await PDFDocument.create();
    // Literal ASCII string (not hex) so the upload can find it in the raw PDF bytes.
    doc.catalog.set(PDFName.of(SHEET_SPEC_KEY), PDFString.of(encoded));
    doc.setTitle("InkConvert — selected letters");
    const fonts = await embedSheetFonts(doc);
    const { width, height } = pageSize();
    const page = doc.addPage([width, height]);
    drawGridPage(page, fonts, i, pageCount, byPage.get(i) ?? [], subtitle);
    pdfs.push(await doc.save({ useObjectStreams: false }));
  }
  return pdfs;
}
