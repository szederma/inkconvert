import { SHEET_CHARS, allSheetCells } from "./charset";

/** Companion JSON for the printable HTML/PDF sheet labels. */
export function sheetLabelMap() {
  return allSheetCells().map((c, i) => ({
    index: i,
    char: SHEET_CHARS[i],
    x: c.x,
    y: c.labelY,
    boxY: c.y,
    w: c.w,
    h: c.h,
  }));
}
