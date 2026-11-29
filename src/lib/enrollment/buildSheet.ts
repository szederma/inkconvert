import { readFile } from "fs/promises";
import path from "path";
import { writeGoodnotesWithPaperPdfs } from "@/lib/ink/goodnotes";
import {
  pageCountForLanguages,
  SHEET_INSTRUCTION_PAGES,
} from "./charset";
import {
  normalizeLanguageIds,
  type LanguageId,
  LANGUAGES,
  sheetCharsForLanguages,
} from "./languages";
import { buildCustomSheetPagePdfs, buildSheetPagePdfs } from "./sheetPdf";
import type { CustomSheetSpec } from "./sheetSpec";

/**
 * Build InkConvert calibration notebook.
 * Guides/labels live in the PDF paper background (not erasable ink).
 * The notes layer starts empty so users only erase their own writing.
 */
export async function buildCalibrationGoodnotes(langs: LanguageId[] = ["en"]): Promise<Uint8Array> {
  const ids = normalizeLanguageIds(langs);
  const templatePath = path.join(
    process.cwd(),
    "public",
    "templates",
    "paper",
    "a4-ruled-yellow.goodnotes",
  );
  const template = await readFile(templatePath);
  const pagePdfs = await buildSheetPagePdfs(ids);
  return writeGoodnotesWithPaperPdfs(template, pagePdfs);
}

/** Notebook with only the chosen characters — fill it in and upload to complete your hand. */
export async function buildCustomSheetGoodnotes(spec: CustomSheetSpec): Promise<Uint8Array> {
  const templatePath = path.join(process.cwd(), "public", "templates", "paper", "a4-ruled-yellow.goodnotes");
  const template = await readFile(templatePath);
  const pagePdfs = await buildCustomSheetPagePdfs(spec);
  return writeGoodnotesWithPaperPdfs(template, pagePdfs);
}

/** @deprecated Prefer buildCalibrationGoodnotes — kept for callers expecting sync document model. */
export function buildSheetDocument(langsInput: LanguageId[] = ["en"]) {
  const langs = normalizeLanguageIds(langsInput);
  const pageCount = pageCountForLanguages(langs);
  return {
    pages: Array.from({ length: pageCount }, () => ({ strokes: [] as never[] })),
    languages: langs,
  };
}

export function sheetMeta(langs: LanguageId[] = ["en"]) {
  const ids = normalizeLanguageIds(langs);
  return {
    languages: ids,
    labels: ids.map((id) => LANGUAGES[id].label),
    charCount: sheetCharsForLanguages(ids).length,
    pages: pageCountForLanguages(ids),
    instructionPages: SHEET_INSTRUCTION_PAGES,
    paperGuides: true,
  };
}
