import {
  type LanguageId,
  normalizeLanguageIds,
  CORE_LOWER,
  CORE_UPPER,
  CORE_DIGITS,
  CORE_PUNCT,
  type CharGroup,
} from "./languages";
import {
  buildSheetSlots,
  sheetCharsForLanguages as planChars,
  sheetGroupsForLanguages,
  type SheetSlot,
  SAMPLE_COUNTS,
} from "./sheetPlan";

export type { CharGroup, LanguageId, SheetSlot };
export {
  normalizeLanguageIds,
  CORE_LOWER,
  CORE_UPPER,
  CORE_DIGITS,
  CORE_PUNCT,
  SAMPLE_COUNTS,
};
export { sheetGroupsForLanguages as groupsForLanguages };

/** Unique characters on the sheet (one entry per letter, not per sample). */
export function sheetCharsForLanguages(langs: LanguageId[]): string[] {
  return planChars(langs);
}

export const DEFAULT_LIGATURES = ["th", "er", "in", "on", "an", "ing", "ch", "sh", "qu"] as const;
export const BASE_GROUPS: readonly CharGroup[] = sheetGroupsForLanguages(["en"]);
export const SHEET_CHARS: string[] = sheetCharsForLanguages(["en"]);

export const SHEET_INSTRUCTION_PAGES = 1;

/**
 * A4 canvas (= PDF pt × 11/6).
 * 9 narrower boxes per row as 3 | 3 | 3 (one letter’s 3 samples stay together).
 * Compact height ≈ natural note size; single-letter cells are intentionally not wide.
 */
export const SHEET_LAYOUT = {
  width: 1091.35,
  height: 1543.46,
  marginX: 36,
  /** Clears page title + rule on grid pages. */
  marginTop: 96,
  marginBottom: 50,
  cols: 9,
  /** Sample group width (a1 a2 a3). */
  groupCols: 3,
  gapX: 8,
  gapY: 10,
  /** Extra space between groups of 3. */
  midGutter: 16,
  labelHeight: 28,
  /** Slightly compact — natural handwriting, not oversized. */
  writeHeight: 72,
  sectionHeaderH: 26,
  /** Gap between section banner and first row of that section. */
  sectionGap: 8,
  sentenceLabelH: 34,
  sentenceWriteH: 72,
  unitFrac: 0.55,
  baselineFrac: 0.78,
  xHeightFrac: 0.45,
  capHeightFrac: 0.75,
  rows: 9,
  cellsPerPage: 9 * 9,
} as const;

export const CANVAS_TO_PDF = 6 / 11;

export interface SheetCell {
  index: number;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  labelY: number;
  char: string;
  variantIndex: number;
  sampleTotal: number;
  kind: SheetSlot["kind"];
  groupId: string;
  groupLabel: string;
  prompt?: string;
  /** True when this cell starts a new section on its page (draw banner above). */
  sectionStart?: boolean;
}

export function sheetCellMetrics(cell: Pick<SheetCell, "y" | "h">) {
  const unit = cell.h * SHEET_LAYOUT.unitFrac;
  const baselineY = cell.y + cell.h * SHEET_LAYOUT.baselineFrac;
  return {
    unit,
    baselineY,
    xHeightY: baselineY - SHEET_LAYOUT.xHeightFrac * unit,
    capY: baselineY - SHEET_LAYOUT.capHeightFrac * unit,
    leftInset: 8,
  };
}

/** X position for column index, including mid gutters after each group of 3. */
export function sheetColX(col: number, cellW: number): number {
  const { marginX, gapX, midGutter, groupCols } = SHEET_LAYOUT;
  const guttersBefore = Math.floor(col / groupCols);
  return marginX + col * (cellW + gapX) + guttersBefore * midGutter;
}

export function sheetCellWidth(): number {
  const { width, marginX, cols, gapX, midGutter, groupCols } = SHEET_LAYOUT;
  const groupCount = Math.ceil(cols / groupCols);
  const usable = width - marginX * 2 - midGutter * Math.max(0, groupCount - 1);
  return (usable - gapX * (cols - 1)) / cols;
}

/** Full calibration sheet for languages (instruction page first). */
export function allSheetCells(langs: LanguageId[] = ["en"], layout?: number): SheetCell[] {
  const ids = normalizeLanguageIds(langs);
  return layoutSheetCells(buildSheetSlots(ids, layout), SHEET_INSTRUCTION_PAGES);
}

/**
 * Pack slots: 9 per row as 3 | 3 | 3. Multi-sample letters start on a group boundary.
 * `startPage` is the first grid page (custom sheets have no instruction page).
 */
export function layoutSheetCells(slots: SheetSlot[], startPage: number): SheetCell[] {
  const {
    width,
    marginX,
    marginTop,
    cols,
    groupCols,
    gapY,
    labelHeight,
    writeHeight,
    height,
    marginBottom,
    sentenceLabelH,
    sentenceWriteH,
    sectionHeaderH,
    sectionGap,
  } = SHEET_LAYOUT;

  const usable = width - marginX * 2;
  const cellW = sheetCellWidth();
  const glyphBlock = labelHeight + writeHeight;
  const glyphPitch = glyphBlock + gapY;
  const sentenceBlock = sentenceLabelH + sentenceWriteH;
  const sentencePitch = sentenceBlock + gapY;
  const contentBottom = height - marginBottom;

  const cells: SheetCell[] = [];
  let page = startPage;
  let cursorY = marginTop;
  let col = 0;
  let lastGroup = "";

  const newPage = () => {
    page += 1;
    cursorY = marginTop;
    col = 0;
  };

  const ensureBlock = (need: number) => {
    if (cursorY + need <= contentBottom) return;
    newPage();
  };

  const endRow = () => {
    if (col === 0) return;
    cursorY += glyphPitch;
    col = 0;
  };

  /**
   * Start a multi-sample character only at col 0 or 3 so samples stay in one group of 3.
   */
  const alignForSamples = (sampleTotal: number) => {
    if (sampleTotal <= 1) {
      if (col + sampleTotal > cols) {
        endRow();
        ensureBlock(glyphPitch);
      }
      return;
    }
    // Prefer starting at a group boundary (0 or 3)
    if (col % groupCols !== 0) {
      const nextGroup = Math.ceil(col / groupCols) * groupCols;
      if (nextGroup + sampleTotal <= cols) {
        col = nextGroup;
      } else {
        endRow();
        ensureBlock(glyphPitch);
      }
    }
    if (col + sampleTotal > cols) {
      endRow();
      ensureBlock(glyphPitch);
    }
  };

  for (const slot of slots) {
    const newSection = slot.groupId !== lastGroup;
    if (newSection) {
      endRow();
      lastGroup = slot.groupId;
      const bodyNeed = slot.kind === "sentence" ? sentencePitch : glyphPitch;
      ensureBlock(sectionHeaderH + sectionGap + bodyNeed);
      cursorY += sectionHeaderH + sectionGap;
    }

    if (slot.kind === "sentence") {
      endRow();
      ensureBlock(sentencePitch);
      cells.push({
        index: slot.index,
        page,
        x: marginX,
        y: cursorY + sentenceLabelH,
        w: usable,
        h: sentenceWriteH,
        labelY: cursorY,
        char: slot.char,
        variantIndex: slot.variantIndex,
        sampleTotal: slot.sampleTotal,
        kind: "sentence",
        groupId: slot.groupId,
        groupLabel: slot.groupLabel,
        prompt: slot.prompt,
        sectionStart: newSection,
      });
      cursorY += sentencePitch;
      col = 0;
      continue;
    }

    if (slot.variantIndex === 0) {
      if (col === 0) ensureBlock(glyphPitch);
      alignForSamples(slot.sampleTotal);
      if (col === 0) ensureBlock(glyphPitch);
    } else if (col === 0) {
      ensureBlock(glyphPitch);
    }

    cells.push({
      index: slot.index,
      page,
      x: sheetColX(col, cellW),
      y: cursorY + labelHeight,
      w: cellW,
      h: writeHeight,
      labelY: cursorY,
      char: slot.char,
      variantIndex: slot.variantIndex,
      sampleTotal: slot.sampleTotal,
      kind: slot.kind,
      groupId: slot.groupId,
      groupLabel: slot.groupLabel,
      sectionStart: newSection && col === 0,
    });

    col += 1;
    if (col >= cols) {
      col = 0;
      cursorY += glyphPitch;
    }
  }

  return cells;
}

export function pageCountForLanguages(langs: LanguageId[]): number {
  const cells = allSheetCells(langs);
  if (!cells.length) return SHEET_INSTRUCTION_PAGES + 1;
  return Math.max(SHEET_INSTRUCTION_PAGES + 1, Math.max(...cells.map((c) => c.page)) + 1);
}

/** @deprecated */
export function sheetCellRect(index: number) {
  return allSheetCells(["en"])[index]!;
}

export function sheetCellRectFor(chars: string[], index: number, langs: LanguageId[] = ["en"]): SheetCell {
  void chars;
  const cells = allSheetCells(langs);
  return cells[index] ?? cells[0]!;
}
