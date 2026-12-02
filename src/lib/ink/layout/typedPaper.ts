import { PAPERS, type PaperId } from "@/lib/ink/types";

/**
 * Advance in glyph units (1 = one ruled pitch) — same space handwriting layout uses.
 * Slightly above MISSING_ADVANCE (0.4) so typed draft clears settled ink.
 */
function glyphAdvance(ch: string): number {
  if (ch === "\t") return 0.4 * 4;
  if (ch === " ") return 0.28;
  if (ch === "\n") return 0;
  return 0.46;
}

/** Paper-canvas width of a substring (ink-like). */
export function inkishTextWidth(text: string, paperPitch: number): number {
  let w = 0;
  for (const ch of text) w += glyphAdvance(ch) * paperPitch;
  return w;
}

/** Visual size for the typed UI font — a bit larger than x-height so draft stays readable. */
export function typedFontSize(paperPitch: number, heading = false) {
  return paperPitch * (heading ? 0.82 : 0.62);
}

export type TypedPaperLine = {
  text: string;
  /** Index of this line’s first character in the normalized source string (UTF-16). */
  startIndex: number;
  /** Baseline y in paper canvas units — same ruled slot handwriting uses. */
  y: number;
  /** 0-based ruled row on the page. */
  row: number;
  heading?: boolean;
};

/** Changed span inside `next` after comparing to `prev` (prefix/suffix aware). */
export function diffTextRange(prev: string, next: string): { start: number; end: number } {
  const a = prev.normalize("NFC");
  const b = next.normalize("NFC");
  let start = 0;
  const min = Math.min(a.length, b.length);
  while (start < min && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  return { start, end: Math.max(start, endB) };
}

/**
 * Wrap typed text onto the same ruled baselines handwriting uses:
 * - paragraphs split on `\n`, blank lines consume ruled rows
 * - soft-wrap with ink-like glyph advances across the paper margins
 * - `# ` headings take a taller slot like layout.ts
 */
export function layoutTypedPaperLines(
  text: string,
  paperId: PaperId,
  opts?: { maxLines?: number },
): {
  lines: TypedPaperLine[];
  paper: (typeof PAPERS)[PaperId];
  fontSize: number;
  maxWidth: number;
} {
  const paper = PAPERS[paperId] ?? PAPERS["ruled-yellow"];
  const maxLines = Math.min(
    opts?.maxLines ?? paper.lineCount,
    Math.max(1, paper.lineCount),
  );
  const fontSize = typedFontSize(paper.pitch);
  const usableWidth = paper.width - paper.marginLeft - paper.marginRight;
  /** Same coordinate system as layout.ts wrap: width in glyph units. */
  const maxWGlyph = usableWidth / paper.pitch;
  const raw = String(text ?? "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n");

  const lines: TypedPaperLine[] = [];
  let nextRow = 0;
  let textCursor = 0;

  const pushRuled = (
    lineText: string,
    startIndex: number,
    gapBefore: number,
    heading: boolean,
  ) => {
    if (lines.length >= maxLines || nextRow >= maxLines) return false;
    // Headings need a free ruled line above (unless at page top) — mirrors layout.ts.
    let target = nextRow + gapBefore;
    if (heading && nextRow > 0) target += 1;
    if (target >= maxLines) return false;
    lines.push({
      text: lineText,
      startIndex,
      row: target,
      y: paper.firstLineY + target * paper.pitch,
      heading,
    });
    nextRow = target + 1;
    return nextRow < maxLines;
  };

  const paras = raw.split("\n");
  let pendingGap = 0;

  for (let paraIdx = 0; paraIdx < paras.length; paraIdx++) {
    if (lines.length >= maxLines) break;
    const para = paras[paraIdx]!;
    const lineStart = textCursor;
    textCursor += para.length + (paraIdx < paras.length - 1 ? 1 : 0);

    const headingMatch = /^# +/.exec(para);
    const heading = headingMatch !== null;
    const markerLen = heading ? headingMatch![0].length : 0;
    const body = heading ? para.slice(markerLen) : para;

    // Empty paragraph: consumes a ruled row as a gap (same as layout pendingGap).
    if (body.trim() === "") {
      if (!heading) pendingGap += 1;
      continue;
    }

    const scale = heading ? 1.6 : 1;
    const limit = maxWGlyph / scale;
    const gapBefore = pendingGap;
    pendingGap = 0;

    let i = 0;
    let firstChunk = true;
    while (i < body.length && lines.length < maxLines) {
      const chunkStart = i;
      let lastBreak = -1;
      let width = 0;
      while (i < body.length) {
        const ch = body[i]!;
        width += glyphAdvance(ch);
        if (ch === " " || ch === "\t") lastBreak = i;
        if (width > limit && i > chunkStart) {
          const cut = lastBreak >= chunkStart ? lastBreak : i;
          const srcStart = lineStart + markerLen + chunkStart;
          pushRuled(
            body.slice(chunkStart, cut),
            srcStart,
            firstChunk ? gapBefore : 0,
            heading && firstChunk,
          );
          firstChunk = false;
          i = cut < i && lastBreak >= chunkStart ? cut + 1 : cut;
          while (i < body.length && body[i] === " ") i += 1;
          break;
        }
        i += 1;
        if (i >= body.length) {
          const srcStart = lineStart + markerLen + chunkStart;
          pushRuled(
            body.slice(chunkStart, i),
            srcStart,
            firstChunk ? gapBefore : 0,
            heading && firstChunk,
          );
          firstChunk = false;
          break;
        }
      }
    }
  }

  if (raw.endsWith("\n") && lines.length < maxLines && nextRow < maxLines) {
    pushRuled("", raw.length, pendingGap, false);
  }

  if (!lines.length) {
    lines.push({
      text: "",
      startIndex: 0,
      row: 0,
      y: paper.firstLineY,
    });
  }

  return { lines, paper, fontSize, maxWidth: usableWidth };
}

/** Deterministic 0–1 drift so SSR and client match (same as landing Hand). */
export function charDrift(i: number) {
  const n = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return n - Math.floor(n);
}
