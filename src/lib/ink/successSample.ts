import { preferencesToInkBody, type CreatePreferences } from "@/lib/ink/preferences";
import { DEFAULT_PAPER, PAPERS, type PaperId } from "@/lib/ink/types";

/**
 * Short success note — lowercase + spaces only.
 * Uses high-frequency letters almost every ready hand has (no caps / punct).
 */
export const SUCCESS_HAND_LINES = "start writing";

/** Unique non-space characters the success sample needs from the user’s hand. */
export function successHandRequiredChars(text = SUCCESS_HAND_LINES): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const ch of text.normalize("NFC")) {
    if (ch === " " || ch === "\n" || ch === "\t" || ch === "\r") continue;
    if (seen.has(ch)) continue;
    seen.add(ch);
    out.push(ch);
  }
  return out;
}

export function successHandHasGaps(missing: unknown, text = SUCCESS_HAND_LINES): boolean {
  if (!Array.isArray(missing) || missing.length === 0) return false;
  const need = new Set(successHandRequiredChars(text));
  for (const raw of missing) {
    const ch = String(raw ?? "").normalize("NFC");
    if (ch && need.has(ch)) return true;
  }
  return false;
}

/**
 * Ink stroke bounds from previewSvg path data.
 * Skips elliptical-arc cap paths (`a`/`A`) — their relative args are not x/y pairs
 * and were shifting the crop left of the real handwriting.
 */
function inkBoundsFromSvg(svg: string): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;

  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    found = true;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const match of svg.matchAll(/\bd="([^"]+)"/gi)) {
    const d = match[1]!;
    // Ribbon end-caps use relative arcs — ignore those paths for bounds.
    if (/[aA]/.test(d)) continue;

    // Absolute M / Q / L points only (what renderPreviewSvg emits for ink).
    const re = /[MLQ]\s*([^MLQHVCSZTZmlqhvcsztaz]+)/g;
    let chunk: RegExpExecArray | null;
    while ((chunk = re.exec(d))) {
      const nums = chunk[1]!.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
      if (!nums) continue;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        include(Number(nums[i]), Number(nums[i + 1]));
      }
    }
  }

  return found ? { minX, minY, maxX, maxY } : null;
}

/**
 * Drop paper stock + ruling, crop tightly around the ink itself
 * so the ceremony shows handwriting alone — large, centered, no notebook page.
 */
export function prepareSuccessHandSvg(svg: string, paperId: PaperId | string): string {
  const paper = PAPERS[(paperId in PAPERS ? paperId : DEFAULT_PAPER) as PaperId] ?? PAPERS[DEFAULT_PAPER];

  // Remove full-page fill and crisp ruling paths from renderPreviewSvg / drawPaper.
  let cleaned = svg
    .replace(/<rect\b[^>]*>/gi, "")
    .replace(/<path\b[^>]*shape-rendering="crispEdges"[^>]*\/?>/gi, "")
    .replace(/<path\b[^>]*shape-rendering='crispEdges'[^>]*\/?>/gi, "");

  const bounds = inkBoundsFromSvg(cleaned);
  const padX = paper.pitch * 0.28;
  const padY = paper.pitch * 0.22;

  let x: number;
  let y: number;
  let w: number;
  let h: number;

  if (bounds) {
    // Tight box around real strokes so xMidYMid centers the handwriting, not empty margin.
    x = bounds.minX - padX;
    y = bounds.minY - padY;
    w = Math.max(paper.pitch * 1.2, bounds.maxX - bounds.minX + padX * 2);
    h = Math.max(paper.pitch * 0.9, bounds.maxY - bounds.minY + padY * 2);
  } else {
    x = Math.max(0, paper.marginLeft * 0.55);
    y = Math.max(0, paper.firstLineY - paper.pitch * 0.78);
    w = Math.min(paper.width - x - paper.marginRight * 0.4, paper.pitch * 7.2);
    h = paper.pitch * 1.35;
  }

  cleaned = cleaned
    .replace(/viewBox="[^"]*"/i, `viewBox="${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}"`)
    .replace(/preserveAspectRatio="[^"]*"/i, 'preserveAspectRatio="xMidYMid meet"')
    .replace(/\swidth="[^"]*"/i, ' width="100%"')
    .replace(/\sheight="[^"]*"/i, ' height="100%"');

  if (!/preserveAspectRatio=/i.test(cleaned)) {
    cleaned = cleaned.replace(/<svg\b/i, '<svg preserveAspectRatio="xMidYMid meet"');
  }

  return cleaned;
}

export type SuccessHandSample = {
  svg: string;
  /** False when required letters are missing — caller should hide handwriting. */
  complete: boolean;
};

/** Prefetch the success lines in the user’s hand before showing the ceremony. */
export async function fetchSuccessHandSample(
  preferences: CreatePreferences,
  signal?: AbortSignal,
): Promise<SuccessHandSample | null> {
  const body = preferencesToInkBody(preferences);
  const handId = String(body.handId || preferences.handId || "");
  if (!handId) return null;

  const res = await fetch("/api/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      ...body,
      handId,
      text: SUCCESS_HAND_LINES,
      pageIndex: 0,
    }),
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => ({}));
  const raw =
    (Array.isArray(data.svgs) && data.svgs[0] ? String(data.svgs[0]) : "") ||
    (data.svg ? String(data.svg) : "");
  if (!raw) return null;

  const complete = !successHandHasGaps(data.missing, SUCCESS_HAND_LINES);
  if (!complete) return { svg: "", complete: false };

  const paperId = String(preferences.paperId || DEFAULT_PAPER);
  return { svg: prepareSuccessHandSvg(raw, paperId), complete: true };
}
