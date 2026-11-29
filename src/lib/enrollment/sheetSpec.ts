/**
 * Custom sheets describe themselves: the spec is stored as a plain ASCII entry in the paper PDF's
 * document catalog. GoodNotes keeps paper PDFs untouched on export, so the upload can rebuild the
 * exact box layout without guessing.
 */
import { entryData, readZip } from "@/lib/ink/goodnotes/zip";
import { buildCustomSlots, normalizeLayoutVersion } from "./sheetPlan";
import { layoutSheetCells, type SheetCell } from "./charset";

export const SHEET_SPEC_KEY = "InkConvertSheet";
export const FULL_SHEET_SPEC_KEY = "InkConvertFullSheet";

export interface CustomSheetSpec {
  v: 1;
  /** Characters on the sheet (NFC). */
  chars: string[];
  /** Samples per character. */
  copies: number;
  /** Replace existing samples of these characters on upload (instead of adding). */
  replace: boolean;
  /** Box layout generation the sheet was drawn with (missing on older sheets = 1). */
  layout?: number;
}

export interface FullSheetSpec {
  v: 1;
  langs: string[];
  pages: number;
  /**
   * Unique non-sentence characters in exact sheet order.
   * Lets upload rebuild the same boxes even if language defaults change later.
   */
  chars?: string[];
  /** Box layout generation the sheet was drawn with (missing on older sheets = 1). */
  layout?: number;
}

export function encodeSheetSpec(spec: CustomSheetSpec): string {
  const json = JSON.stringify({
    v: 1,
    c: spec.chars,
    n: spec.copies,
    r: spec.replace ? 1 : 0,
    s: normalizeLayoutVersion(spec.layout),
  });
  return Buffer.from(json, "utf8").toString("base64url");
}

export function decodeSheetSpec(raw: string): CustomSheetSpec | null {
  try {
    const o = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Record<string, unknown>;
    if (o.v !== 1 || !Array.isArray(o.c)) return null;
    const chars = o.c.map((c) => String(c).normalize("NFC")).filter(Boolean);
    if (!chars.length) return null;
    return {
      v: 1,
      chars,
      copies: Math.max(1, Math.min(5, Number(o.n) || 3)),
      replace: o.r === 1,
      layout: normalizeLayoutVersion(o.s),
    };
  } catch {
    return null;
  }
}

export function encodeFullSheetSpec(spec: FullSheetSpec): string {
  const payload: Record<string, unknown> = {
    v: 1,
    l: spec.langs,
    p: spec.pages,
    s: normalizeLayoutVersion(spec.layout),
  };
  if (spec.chars?.length) payload.c = spec.chars;
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeFullSheetSpec(raw: string): FullSheetSpec | null {
  try {
    const o = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Record<string, unknown>;
    if (o.v !== 1 || !Array.isArray(o.l)) return null;
    const langs = o.l.map((v) => String(v).trim()).filter(Boolean);
    const pages = Math.max(1, Number(o.p) || 0);
    if (!langs.length || !pages) return null;
    const chars = Array.isArray(o.c)
      ? o.c.map((c) => String(c).normalize("NFC")).filter(Boolean)
      : undefined;
    return {
      v: 1,
      langs,
      pages,
      chars: chars?.length ? chars : undefined,
      layout: normalizeLayoutVersion(o.s),
    };
  } catch {
    return null;
  }
}

/** Box layout of a custom sheet — identical on download and upload. */
export function customSheetCells(spec: CustomSheetSpec): SheetCell[] {
  return layoutSheetCells(buildCustomSlots(spec.chars, spec.copies, normalizeLayoutVersion(spec.layout)), 0);
}

const MARKER = new RegExp(`/${SHEET_SPEC_KEY}\\s*\\(([A-Za-z0-9_-]+)\\)`);
const FULL_MARKER = new RegExp(`/${FULL_SHEET_SPEC_KEY}\\s*\\(([A-Za-z0-9_-]+)\\)`);

/** Finds the spec in a filled `.goodnotes` (any paper PDF attachment). Null for the full sheet. */
export function findSheetSpec(file: Uint8Array): CustomSheetSpec | null {
  try {
    const zip = readZip(file);
    for (const e of zip.entries) {
      if (!e.name.startsWith("attachments/")) continue;
      const data = entryData(e);
      if (data.length < 5 || data[0] !== 0x25 || data[1] !== 0x50) continue;
      const m = MARKER.exec(Buffer.from(data).toString("latin1"));
      if (m) {
        const spec = decodeSheetSpec(m[1]!);
        if (spec) return spec;
      }
    }
  } catch {
    /* not a zip / unreadable — treat as full sheet */
  }
  return null;
}

/** Finds the full-sheet template metadata embedded in newer calibration sheets. */
export function findFullSheetSpec(file: Uint8Array): FullSheetSpec | null {
  try {
    const zip = readZip(file);
    for (const e of zip.entries) {
      if (!e.name.startsWith("attachments/")) continue;
      const data = entryData(e);
      if (data.length < 5 || data[0] !== 0x25 || data[1] !== 0x50) continue;
      const m = FULL_MARKER.exec(Buffer.from(data).toString("latin1"));
      if (m) {
        const spec = decodeFullSheetSpec(m[1]!);
        if (spec) return spec;
      }
    }
  } catch {
    /* not a zip / unreadable — treat as no embedded full-sheet metadata */
  }
  return null;
}

export type InkConvertSheetIdentity =
  | { kind: "custom"; spec: CustomSheetSpec }
  | { kind: "full"; spec: FullSheetSpec };

/**
 * Every InkConvert download embeds a marker in the paper PDF.
 * Ordinary GoodNotes notebooks do not — use this to reject non-template uploads.
 */
export function identifyInkConvertSheet(file: Uint8Array): InkConvertSheetIdentity | null {
  const custom = findSheetSpec(file);
  if (custom) return { kind: "custom", spec: custom };
  const full = findFullSheetSpec(file);
  if (full) return { kind: "full", spec: full };
  return null;
}

export const NOT_INKCONVERT_SHEET_ERROR =
  "This isn’t an InkConvert character sheet. Only the sheet you download from setup (or Handwriting) works. Open that exact notebook in GoodNotes, fill it in, then Share → Export → GoodNotes and upload that file — not another notebook.";
