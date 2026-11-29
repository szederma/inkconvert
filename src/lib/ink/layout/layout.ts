/**
 * Text → handwriting layout engine.
 *
 * Takes plain text (with "# " headings) and the user's glyph samples (glyph space, see
 * src/types.ts) and produces Goodnotes page strokes (canvas units) sitting on the ruled lines.
 */
import { groupStrokesForExport } from '../inkGroups';
import { PAPER_A4_RULED, mmToCanvas } from '../types';
import type { DocumentContent, Glyph, PageContent, PageStroke, Rgba } from '../types';
import type { SegmentSeed } from '../segmentSeeds';
import { segmentAt } from '../segmentSeeds';
import { mixSeed, Rng } from './rng';
import type { CaretMap, CaretPara } from './caret';

/** Paper geometry, structurally compatible with {@link PAPER_A4_RULED}. */
export interface PaperGeometry {
  width: number;
  height: number;
  pitch: number;
  firstLineY: number;
  lineCount: number;
  marginLeft: number;
  marginRight: number;
  /** Preview: white stock vs cream. */
  white?: boolean;
  /** Preview: square grid vs horizontal rules. */
  grid?: boolean;
  /** Template basename (e.g. a4-ruled-yellow) — embeds the real paper preview image. */
  file?: string;
}

/** Jitter amplitudes (maximum deviation). Set a field to 0 to disable it. */
export interface JitterOptions {
  /** Per-glyph vertical offset, in glyph units (pitch × scale). */
  baseline: number;
  /** Per-glyph relative size change (0.03 = ±3 %). */
  scale: number;
  /** Per-glyph rotation in degrees. */
  rotationDeg: number;
  /** Per-glyph horizontal spacing change, in glyph units. */
  spacing: number;
  /** Per-line baseline offset and drift (slope over the full line), in glyph units. */
  lineDrift: number;
  /** Perpendicular path micro-noise in glyph units (applied in canvas space × unitPx). */
  pathNoise: number;
}

export interface LayoutOptions {
  paper?: PaperGeometry;
  /** Body stroke width in mm (default 0.25). */
  bodyWidthMm?: number;
  /** Heading stroke width in mm (default 0.70). */
  headingWidthMm?: number;
  color?: Rgba;
  /** Body glyph size relative to the line pitch (default 1.0 = as captured). */
  glyphScale?: number;
  /** Heading size relative to the body size (default 1.6). */
  headingScale?: number;
  /** Extra space between glyphs, glyph units (default 0). */
  letterSpacing?: number;
  /** Width of one space, glyph units (default: " " glyph advance, else derived from advances). */
  wordSpacing?: number;
  /** Factor on the word gap (default 1). */
  wordSpacingScale?: number;
  /** Seed for all randomness (default 1). */
  seed?: number;
  /**
   * Optional per-range seed overrides (character indices into the normalized text).
   * Lets the user reshuffle a selection without changing the rest of the page.
   */
  segmentSeeds?: SegmentSeed[];
  /** Jitter amplitudes; partial objects are merged with the defaults. */
  jitter?: Partial<JitterOptions>;
  /**
   * Micro perpendicular noise on stroke points (glyph units). Makes stamps look less geometric.
   * Default comes from {@link DEFAULT_JITTER}.pathNoise via jitter merge — also set here directly.
   */
  pathNoise?: number;
  /** Uniform = constant tip; expressive = slight per-stroke width variation (fountain/brush). */
  penWidthMode?: "uniform" | "expressive";
  /** Relative per-stroke width jitter when expressive (0.16 ≈ ±16 %). */
  penWidthJitter?: number;
  /** Thin / thick width multipliers learned from the uploaded pen (expressive only). */
  penWidthRange?: [number, number];
  /** Learned lean (dx/dy). Applied as shear so letters match the user’s slant. */
  slant?: number;
  /** Learned relative size variation — boosts per-glyph scale jitter. */
  sizeJitter?: number;
  /** Learned micro irregularity — boosts organic path warp. */
  tremor?: number;
  /** Learned baseline wander along the line. */
  baselineWobble?: number;
  /**
   * Only count pages / lines and collect missing characters; pages come back without strokes. Much cheaper than a
   * full layout (used for the page count of long texts while only the first pages are previewed).
   */
  measureOnly?: boolean;
  /** Also return where each character landed (on-page editing). */
  trackCaret?: boolean;
}

export interface LayoutStats {
  pages: number;
  /** Ruled lines carrying text. */
  textLines: number;
  headings: number;
  glyphsPlaced: number;
  strokes: number;
  /** Number of character occurrences without a glyph. */
  missingOccurrences: number;
}

export interface LayoutResult {
  doc: DocumentContent;
  /** Unique characters without a glyph, in order of first occurrence. */
  missing: string[];
  stats: LayoutStats;
  /** Present when {@link LayoutOptions.trackCaret} is set. */
  caret?: CaretMap;
}

export const DEFAULT_INK: Rgba = { r: 30 / 255, g: 27 / 255, b: 27 / 255, a: 1 };

export const DEFAULT_JITTER: JitterOptions = {
  baseline: 0.028,
  scale: 0.04,
  rotationDeg: 1.8,
  spacing: 0.028,
  lineDrift: 0.024,
  pathNoise: 0.012,
};

/**
 * Tiny correlated offsets on the user’s own points — never Catmull-resample.
 * Densifying through splines was washing out enrolled handwriting into geometry.
 */
function organicWarp(
  pts: { x: number; y: number }[],
  bendPx: number,
  tremorPx: number,
  rng: Rng,
  r3: (v: number) => number,
): { x: number; y: number }[] {
  if (pts.length < 3) return pts.map((p) => ({ x: r3(p.x), y: r3(p.y) }));
  // Negligible motion: keep the enrolled polyline exactly (just quantize).
  if (bendPx <= 0.05 && tremorPx <= 0.05) {
    return pts.map((p) => ({ x: r3(p.x), y: r3(p.y) }));
  }
  const n = pts.length;
  const cum = new Array<number>(n);
  cum[0] = 0;
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    cum[i] = cum[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y);
  }
  const total = cum[n - 1]! || 1;
  const phase1 = rng.next() * Math.PI * 2;
  const phase2 = rng.next() * Math.PI * 2;
  const waves = 0.85 + rng.next() * 0.55;
  const tremFreq = 2.8 + rng.next() * 2.4;

  return pts.map((p, i) => {
    if (i === 0 || i === n - 1) return { x: r3(p.x), y: r3(p.y) };
    const t = cum[i]! / total;
    const prev = pts[i - 1]!;
    const next = pts[Math.min(n - 1, i + 1)]!;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const bend = Math.sin(t * Math.PI * waves + phase1) * bendPx;
    const trem = Math.sin(t * Math.PI * tremFreq + phase2) * tremorPx;
    const off = bend + trem;
    return {
      x: r3(p.x + nx * off),
      y: r3(p.y + ny * off),
    };
  });
}

/** Remap optional per-point pressure onto a densified / warped polyline via arc length. */
function remapPressure(
  src: { x: number; y: number }[],
  pressure: (number | undefined)[],
  dst: { x: number; y: number }[],
): (number | undefined)[] {
  if (src.length !== pressure.length || src.length < 2 || dst.length < 1) return pressure;
  const cumSrc = new Array<number>(src.length);
  cumSrc[0] = 0;
  for (let i = 1; i < src.length; i++) {
    cumSrc[i] =
      cumSrc[i - 1]! + Math.hypot(src[i]!.x - src[i - 1]!.x, src[i]!.y - src[i - 1]!.y);
  }
  const totalSrc = cumSrc[src.length - 1]! || 1;
  const cumDst = new Array<number>(dst.length);
  cumDst[0] = 0;
  for (let i = 1; i < dst.length; i++) {
    cumDst[i] =
      cumDst[i - 1]! + Math.hypot(dst[i]!.x - dst[i - 1]!.x, dst[i]!.y - dst[i - 1]!.y);
  }
  const totalDst = cumDst[dst.length - 1]! || 1;
  const out: (number | undefined)[] = [];
  for (let i = 0; i < dst.length; i++) {
    const t = (cumDst[i]! / totalDst) * totalSrc;
    let j = 1;
    while (j < cumSrc.length && cumSrc[j]! < t) j++;
    const a = j - 1;
    const b = Math.min(cumSrc.length - 1, j);
    const pa = pressure[a];
    const pb = pressure[b];
    if (typeof pa !== "number" && typeof pb !== "number") {
      out.push(undefined);
      continue;
    }
    const va = typeof pa === "number" ? pa : pb!;
    const vb = typeof pb === "number" ? pb : pa!;
    const span = cumSrc[b]! - cumSrc[a]! || 1;
    const u = (t - cumSrc[a]!) / span;
    out.push(va + (vb - va) * u);
  }
  return out;
}

/**
 * Fountain / brush: smooth width envelope along the stroke.
 * Downstrokes thicken, upstrokes thin — like a real nib — plus a slow modulation.
 * Prefers enrolled pressure (`p`) when present on glyph points (mapped after transform).
 */
function expressiveWidths(
  pts: { x: number; y: number }[],
  baseWidth: number,
  amp: number,
  rng: Rng,
  pressure?: (number | undefined)[],
  learnedRange?: [number, number],
): number[] {
  const n = pts.length;
  if (n === 0) return [];
  if (amp <= 0 || n < 2) return pts.map(() => baseWidth);

  const thin = learnedRange?.[0] ?? Math.max(0.45, 1 - amp * 1.15);
  const thick = learnedRange?.[1] ?? 1 + amp * 1.35;
  let lo = baseWidth * thin;
  let hi = baseWidth * thick;
  const phase = rng.next() * Math.PI * 2;
  const raw: number[] = new Array(n);

  // Prefer captured pressure when the sheet was written with a pressure pen.
  let usedPressure = false;
  if (pressure && pressure.length === n) {
    const vals = pressure.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    if (vals.length >= Math.max(2, Math.floor(n * 0.5))) {
      const med = [...vals].sort((a, b) => a - b)[vals.length >> 1]!;
      const scale = med > 0.05 ? baseWidth / med : baseWidth;
      // Recorded pressure is the writer's own nib — only stop physically implausible spikes.
      lo = baseWidth * Math.min(thin, 0.3);
      hi = baseWidth * Math.max(thick, 2.6);
      for (let i = 0; i < n; i++) {
        const p = pressure[i];
        raw[i] =
          typeof p === "number" && Number.isFinite(p)
            ? Math.min(hi, Math.max(lo, p * scale))
            : baseWidth;
      }
      usedPressure = true;
    }
  }

  if (!usedPressure) {
    let cum = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        const a = pts[i - 1]!;
        const b = pts[i]!;
        cum += Math.hypot(b.x - a.x, b.y - a.y);
      }
      const prev = pts[Math.max(0, i - 1)]!;
      const next = pts[Math.min(n - 1, i + 1)]!;
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      // Canvas y grows downward: dy>0 is a downstroke → thicker nib.
      const dir = dy / len;
      const down = 0.5 + 0.5 * dir;
      const nib = learnedRange ? thin + (thick - thin) * down : 0.72 + 0.28 * down;
      const slow = 1 + Math.sin(cum * 0.055 + phase) * amp * 0.4;
      raw[i] = Math.min(hi, Math.max(lo, baseWidth * nib * slow));
    }
  }

  // 3-tap smooth so width changes feel continuous, not stepped.
  const out: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = raw[Math.max(0, i - 1)]!;
    const b = raw[i]!;
    const c = raw[Math.min(n - 1, i + 1)]!;
    out[i] = Math.round(((a + b * 2 + c) / 4) * 1000) / 1000;
  }
  return out;
}

const TAB_SPACES = 4;
/** Width reserved for a character without a glyph, glyph units. */
const MISSING_ADVANCE = 0.4;

/** A shaped unit: one glyph (possibly a ligature) or a missing-character gap. */
interface Unit {
  glyph: Glyph | null;
  advance: number;
  /** Start index in the full normalized source text (for stable / selection seeds). */
  textIndex: number;
  /** UTF-16 length of the source characters this unit covers. */
  len: number;
}

type Token = { kind: 'space' } | { kind: 'word'; units: Unit[] };

/** A wrapped line: units with x positions in glyph units (unscaled) relative to the line start. */
interface WrappedLine {
  heading: boolean;
  /** Ruled lines to skip before this line (paragraph gaps). */
  gapBefore: number;
  placed: { unit: Unit; x: number }[];
  /** Source paragraph (raw line) index. */
  para?: number;
}

/**
 * A glyph that can be placed: finite advance and only finite points. Anything else (corrupt storage, NaN from a bad
 * normalisation) is treated like a missing character instead of producing NaN coordinates in the file.
 */
function usableGlyph(g: Glyph): boolean {
  if (typeof g.advance !== 'number' || !Number.isFinite(g.advance) || !Array.isArray(g.strokes)) return false;
  for (const s of g.strokes) {
    if (!Array.isArray(s)) return false;
    for (const p of s) if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  }
  return true;
}

class GlyphIndex {
  private byKey = new Map<string, Glyph[]>();
  /** Recent variant indices per key — avoid stamped repeats of the same sample. */
  private recent = new Map<string, number[]>();
  readonly maxKeyLen: number;

  constructor(glyphs: Glyph[]) {
    let maxLen = 1;
    for (const g of glyphs) {
      if (!g || typeof g.char !== 'string' || g.char.length === 0 || !usableGlyph(g)) continue;
      const key = g.char.normalize('NFC');
      let list = this.byKey.get(key);
      if (!list) this.byKey.set(key, (list = []));
      list.push(g);
      maxLen = Math.max(maxLen, Array.from(key).length);
    }
    for (const list of this.byKey.values()) list.sort((a, b) => a.variant - b.variant);
    this.maxKeyLen = maxLen;
  }

  has(key: string): boolean {
    return this.byKey.has(key);
  }

  get(key: string): Glyph[] | undefined {
    return this.byKey.get(key);
  }

  /**
   * Pick a real enrolled sample. Cycles through variants so the same letter
   * doesn’t stamp identically — still 100% the user’s handwriting.
   */
  pick(key: string, rng: Rng): Glyph {
    const list = this.byKey.get(key)!;
    const hist = this.recent.get(key) ?? [];
    let i = rng.int(list.length);
    if (list.length > 1) {
      const banned = new Set(hist.slice(-Math.min(2, list.length - 1)));
      const pool = list.map((_, idx) => idx).filter((idx) => !banned.has(idx));
      if (pool.length) i = pool[rng.int(pool.length)]!;
      else if (i === hist[hist.length - 1]) i = (i + 1) % list.length;
    }
    const next = [...hist, i].slice(-3);
    this.recent.set(key, next);
    return list[i]!;
  }

  /** Repeat-avoidance is per word, so edits elsewhere never change which samples a word uses. */
  resetRecent(): void {
    this.recent.clear();
  }

  allGlyphs(): Glyph[] {
    return [...this.byKey.values()].flat();
  }
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Highest point above the baseline over the glyph set (positive number, glyph units). */
function ascentOf(glyphs: Glyph[]): number {
  let minY = 0;
  for (const g of glyphs) for (const s of g.strokes) for (const p of s) if (p.y < minY) minY = p.y;
  return -minY;
}

/** Split a word into units, greedily preferring the longest available glyph key. */
function shapeWord(
  word: string,
  index: GlyphIndex,
  rngAt: (textIndex: number) => Rng,
  textIndex0: number,
  missing: Map<string, number>,
): Unit[] {
  const cps = Array.from(word);
  const units: Unit[] = [];
  index.resetRecent();
  let i = 0;
  // Map code-point offset → UTF-16 index within this word for absolute textIndex.
  const utf16At: number[] = [0];
  for (const ch of cps) utf16At.push(utf16At[utf16At.length - 1]! + ch.length);

  while (i < cps.length) {
    const abs = textIndex0 + utf16At[i]!;
    let matched = 0;
    for (let len = Math.min(index.maxKeyLen, cps.length - i); len >= 1; len--) {
      const key = cps.slice(i, i + len).join('');
      if (index.has(key)) {
        const glyph = index.pick(key, rngAt(abs));
        units.push({
          glyph,
          advance: Math.max(0, glyph.advance),
          textIndex: abs,
          len: utf16At[i + len]! - utf16At[i]!,
        });
        matched = len;
        break;
      }
    }
    if (matched === 0) {
      const ch = cps[i]!;
      missing.set(ch, (missing.get(ch) ?? 0) + 1);
      units.push({ glyph: null, advance: MISSING_ADVANCE, textIndex: abs, len: ch.length });
      matched = 1;
    }
    i += matched;
  }
  return units;
}

function tokenize(
  text: string,
  index: GlyphIndex,
  rngAt: (textIndex: number) => Rng,
  textOffset: number,
  missing: Map<string, number>,
): Token[] {
  const tokens: Token[] = [];
  let cursor = textOffset;
  for (const part of text.split(/([ \t])/)) {
    if (part === '') continue;
    if (part === ' ' || part === '\t') {
      const n = part === '\t' ? TAB_SPACES : 1;
      for (let k = 0; k < n; k++) tokens.push({ kind: 'space' });
      cursor += 1;
    } else {
      tokens.push({ kind: 'word', units: shapeWord(part, index, rngAt, cursor, missing) });
      cursor += part.length;
    }
  }
  return tokens;
}

function wordWidth(units: Unit[], letterSpacing: number): number {
  let w = 0;
  for (let i = 0; i < units.length; i++) w += units[i].advance + (i > 0 ? letterSpacing : 0);
  return w;
}

/**
 * Word-wrap one paragraph. `maxWidth` is in unscaled glyph units for this paragraph's scale.
 * Words longer than a line are broken between units.
 */
function wrapParagraph(
  tokens: Token[],
  maxWidth: number,
  letterSpacing: number,
  wordSpacing: number,
  heading: boolean,
  gapBefore: number,
): WrappedLine[] {
  const lines: WrappedLine[] = [];
  let cur: WrappedLine = { heading, gapBefore, placed: [] };
  let x = 0;
  let pendingSpace = 0;
  let hasInk = false;
  const EPS = 1e-9;

  const newLine = () => {
    lines.push(cur);
    cur = { heading, gapBefore: 0, placed: [] };
    x = 0;
    pendingSpace = 0;
    hasInk = false;
  };

  for (const t of tokens) {
    if (t.kind === 'space') {
      pendingSpace += wordSpacing;
      continue;
    }
    // Leading spaces of a paragraph indent; spaces at a wrap point vanish.
    const lead = hasInk || lines.length === 0 ? pendingSpace : 0;
    const w = wordWidth(t.units, letterSpacing);
    if (hasInk && x + lead + w > maxWidth + EPS && w <= maxWidth + EPS) newLine();
    // Place the word; if it is longer than a whole line, break it between units.
    let px = hasInk || lines.length === 0 ? x + Math.min(lead, maxWidth / 2) : 0;
    t.units.forEach((u, i) => {
      let gap = i > 0 ? letterSpacing : 0;
      if (cur.placed.length > 0 && px + gap + u.advance > maxWidth + EPS) {
        newLine();
        px = 0;
        gap = 0;
      }
      px += gap;
      cur.placed.push({ unit: u, x: px });
      px += u.advance;
      hasInk = true;
    });
    x = px;
    pendingSpace = 0;
  }
  // An empty paragraph text still occupies its line (e.g. "# " alone): push it only if it has ink.
  if (cur.placed.length > 0) lines.push(cur);
  return lines;
}

/** Lay out `text` with the given glyphs. Never throws on unusual input. */
export function layoutText(text: string, glyphs: Glyph[], opts: LayoutOptions = {}): LayoutResult {
  const paper = opts.paper ?? PAPER_A4_RULED;
  const bodyScale = opts.glyphScale ?? 1.0;
  const headingScaleRel = opts.headingScale ?? 1.6;
  const headingScale = bodyScale * headingScaleRel;
  const bodyWidth = mmToCanvas(opts.bodyWidthMm ?? 0.25);
  const headingWidth = mmToCanvas(opts.headingWidthMm ?? 0.7);
  const color: Rgba = { ...(opts.color ?? DEFAULT_INK) };
  const jitter: JitterOptions = { ...DEFAULT_JITTER, ...(opts.jitter ?? {}) };
  const letterSpacing = opts.letterSpacing ?? 0;
  const baseSeed = opts.seed ?? 1;
  const segments = opts.segmentSeeds;

  const rngAt = (textIndex: number, salt = 0) => {
    const run = segmentAt(textIndex, segments);
    const offset = run ? textIndex - (run.origin ?? 0) : textIndex;
    return new Rng(mixSeed(baseSeed, run?.seed ?? 0, offset + 1, salt));
  };

  const index = new GlyphIndex(Array.isArray(glyphs) ? glyphs : []);
  const all = index.allGlyphs();
  const advances = all.filter((g) => Array.from(g.char).length === 1 && g.char !== ' ').map((g) => g.advance);
  // Learned word gap comes only from hand metrics (sentence lines), so the "use learned" toggle
  // is honoured; fallback is intentionally tighter than a full glyph advance.
  const rawWord = opts.wordSpacing ?? Math.max(0.22, median(advances) * 1.12 || 0.35);
  const wordSpacing = Math.min(1.45, Math.max(0.16, rawWord * (opts.wordSpacingScale ?? 1)));
  const widthMode = opts.penWidthMode ?? "uniform";
  const widthJitter = Math.max(0, opts.penWidthJitter ?? 0);
  const pathNoise = opts.pathNoise ?? jitter.pathNoise;
  const baseSlant = opts.slant ?? 0;
  const sizeJitter = Math.max(0, opts.sizeJitter ?? 0);
  const tremor = Math.max(0, opts.tremor ?? 0);
  const baselineWobble = Math.max(0, opts.baselineWobble ?? 0.02);
  const ascent = Math.min(1.5, Math.max(0.5, ascentOf(all) || 0.75));
  /** Heading needs this many free ruled lines above its baseline line (unless at page top). */
  const headingLinesAbove = Math.max(0, Math.ceil(ascent * headingScaleRel - 1e-6) - 1);

  const missing = new Map<string, number>();
  const usableWidth = paper.width - paper.marginLeft - paper.marginRight;

  // ---- Phase 1: parse paragraphs and wrap. ----
  const normalized = String(text ?? '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n');
  const lines: WrappedLine[] = [];
  const track = Boolean(opts.trackCaret) && !opts.measureOnly;
  const caretParas: CaretPara[] = [];
  /** Blank paragraphs: which wrapped line follows them and their ruled offset in the gap. */
  const blankSlots: { para: number; beforeLine: number; ordinal: number }[] = [];
  let pendingGap = 0;
  let textCursor = 0;
  normalized.split('\n').forEach((raw, paraIdx) => {
    const lineStart = textCursor;
    textCursor += raw.length + 1;
    const headingMatch = /^# +/.exec(raw);
    const heading = headingMatch !== null;
    const body = heading ? raw.slice(headingMatch![0].length).trimEnd() : raw.trimEnd();
    const bodyOffset = lineStart + (heading ? headingMatch![0].length : 0);
    const scale = heading ? headingScale : bodyScale;
    if (track) {
      caretParas.push({
        start: lineStart,
        end: lineStart + raw.length,
        boxes: [],
        spacePx: wordSpacing * paper.pitch * scale,
      });
    }
    if (body.trim() === '') {
      if (track) blankSlots.push({ para: paraIdx, beforeLine: lines.length, ordinal: pendingGap });
      if (!heading) pendingGap++;
      return;
    }
    const maxW = usableWidth / (paper.pitch * scale);
    const tokens = tokenize(body, index, rngAt, bodyOffset, missing);
    const wrapped = wrapParagraph(tokens, maxW, letterSpacing, wordSpacing, heading, pendingGap);
    for (const w of wrapped) w.para = paraIdx;
    pendingGap = 0;
    lines.push(...wrapped);
  });

  // ---- Phase 2: assign ruled lines / pages and emit strokes. ----
  const pages: PageContent[] = [];
  let page: PageContent | null = null;
  let nextLine = 0;
  const stats: LayoutStats = {
    pages: 0,
    textLines: 0,
    headings: 0,
    glyphsPlaced: 0,
    strokes: 0,
    missingOccurrences: 0,
  };
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  let layoutLineIndex = 0;
  let blankCursor = 0;
  /**
   * Stable id so all pen strokes of one writing unit (letter, ligature, accent cluster)
   * export as one GoodNotes object. Connected neighbours may share an id after consolidate.
   */
  let nextCharacterId = 1;

  const placeBlanksBefore = (lineIdx: number) => {
    while (blankCursor < blankSlots.length && blankSlots[blankCursor]!.beforeLine <= lineIdx) {
      const slot = blankSlots[blankCursor++]!;
      const pageIdx = Math.max(0, pages.length - 1);
      const row = page && nextLine > 0 ? nextLine + slot.ordinal : slot.ordinal;
      const clamped = Math.min(Math.max(0, paper.lineCount - 1), row);
      caretParas[slot.para]!.blank = {
        page: row >= paper.lineCount ? pageIdx + 1 : pageIdx,
        baseY: paper.firstLineY + (row >= paper.lineCount ? 0 : clamped) * paper.pitch,
      };
    }
  };

  for (const [lineIdx, line] of lines.entries()) {
    if (track) placeBlanksBefore(lineIdx);
    let target = nextLine + line.gapBefore;
    if (page && nextLine > 0 && line.heading) target += headingLinesAbove; // room for tall heading glyphs
    if (!page) {
      // Blank lines typed at the very top push the first line down, like a word processor.
      page = { strokes: [] };
      pages.push(page);
      target = Math.min(target, Math.max(0, paper.lineCount - 1));
    } else if (target >= paper.lineCount) {
      page = { strokes: [] };
      pages.push(page);
      target = 0;
    }
    nextLine = target + 1;
    stats.textLines++;
    if (line.heading) stats.headings++;

    if (opts.measureOnly) {
      for (const { unit } of line.placed) {
        if (unit.glyph) stats.glyphsPlaced++;
        else stats.missingOccurrences++;
      }
      layoutLineIndex++;
      continue;
    }
    const scale = line.heading ? headingScale : bodyScale;
    const unitPx = paper.pitch * scale; // canvas units per glyph unit
    const width = line.heading ? headingWidth : bodyWidth;
    const baseY = paper.firstLineY + target * paper.pitch;
    // Line rhythm follows the line's first letter, so inserting lines elsewhere doesn't move it.
    const firstUnit = line.placed[0]?.unit;
    const lineRng = firstUnit
      ? rngAt(firstUnit.textIndex, 770_011)
      : new Rng(mixSeed(baseSeed, 770_011, layoutLineIndex));
    layoutLineIndex++;
    const lineOffset = lineRng.soft() * jitter.lineDrift * unitPx;
    const lineSlope =
      (lineRng.soft() * (jitter.lineDrift + baselineWobble * 0.45) * unitPx) / Math.max(1, usableWidth);
    const lineWavePhase = lineRng.next() * Math.PI * 2;
    const lineWaveAmp = (jitter.baseline * 0.4 + baselineWobble * 0.5) * unitPx;
    let spacingAcc = 0;
    let wordDrift = 0;
    // Enrolled ink already carries the user’s slant — do not shear again (looks geometric).
    // Tiny residual only when naturalness is high and we have almost no lean in the samples.
    const slantBase =
      Math.abs(baseSlant) < 0.04 ? Math.max(-0.04, Math.min(0.05, baseSlant * 0.25)) : 0;

    const lineStrokeFrom = page.strokes.length;
    for (const { unit, x } of line.placed) {
      const gRng = rngAt(unit.textIndex);
      // Soft word-boundary: spaces damp accumulating hand drift.
      if (!unit.glyph || unit.glyph.char === " ") wordDrift *= 0.2;
      spacingAcc += gRng.soft() * jitter.spacing;
      if (track && line.para != null) {
        const x0 = paper.marginLeft + (x + spacingAcc) * unitPx;
        caretParas[line.para]!.boxes.push({
          i: unit.textIndex,
          len: unit.len,
          page: pages.length - 1,
          x0: r3(x0),
          x1: r3(x0 + unit.advance * unitPx),
          baseY,
          h: ascent * unitPx,
          row: lineIdx,
        });
      }
      wordDrift += gRng.soft() * (jitter.baseline * 0.28 + baselineWobble * 0.4) * unitPx;
      const dyGlyph = gRng.soft() * jitter.baseline;
      const scaleAmp = jitter.scale + sizeJitter * 0.35;
      const ds = 1 + gRng.soft() * scaleAmp;
      const rot = (gRng.soft() * jitter.rotationDeg * Math.PI) / 180;
      const slant = slantBase + gRng.soft() * (slantBase === 0 ? 0.008 : 0.012);
      if (!unit.glyph) {
        stats.missingOccurrences++;
        continue;
      }
      const g = unit.glyph;
      const originX = paper.marginLeft + (x + spacingAcc) * unitPx;
      // Rotate/scale around the glyph's horizontal centre on the baseline, so it stays on the line.
      const cx = g.advance / 2;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const wave = Math.sin(originX * 0.01 + lineWavePhase) * lineWaveAmp;
      const localY =
        baseY +
        lineOffset +
        lineSlope * (originX - paper.marginLeft) +
        dyGlyph * unitPx +
        wordDrift * 0.14 +
        wave;
      const placed: PageStroke[] = [];
      let finite = true;
      for (const s of g.strokes) {
        if (!Array.isArray(s) || s.length === 0) continue;
        let pts: { x: number; y: number }[] = [];
        const srcPressure: (number | undefined)[] = [];
        for (const p of s) {
          // Keep the enrolled curve; only tiny optional shear when samples were nearly upright.
          const sx = p.x - cx + p.y * slant;
          const sy = p.y;
          const lx = sx * ds;
          const ly = sy * ds;
          const rx = lx * cos - ly * sin;
          const ry = lx * sin + ly * cos;
          const px = r3(originX + (cx + rx) * unitPx);
          const py = r3(localY + ry * unitPx);
          if (!Number.isFinite(px) || !Number.isFinite(py)) finite = false;
          pts.push({ x: px, y: py });
          srcPressure.push(typeof p.p === "number" ? p.p : undefined);
        }
        // Very light motion so repeats aren’t stamped — enrolled shape stays dominant.
        const bendPx = Math.min(unitPx * 0.018, (pathNoise * 0.55 + tremor * 0.45) * unitPx);
        const tremorPx = Math.min(unitPx * 0.012, (pathNoise * 0.4 + tremor * 0.7) * unitPx);
        const beforeWarp = pts;
        pts = organicWarp(pts, bendPx, tremorPx, gRng, r3);
        const pressureForWidth =
          srcPressure.length === beforeWarp.length
            ? pts.length === beforeWarp.length
              ? srcPressure
              : remapPressure(beforeWarp, srcPressure, pts)
            : undefined;

        if (widthMode === "expressive" && widthJitter > 0) {
          const widths = expressiveWidths(
            pts,
            width,
            widthJitter,
            gRng,
            pressureForWidth,
            opts.penWidthRange,
          );
          const avg = widths.reduce((a, b) => a + b, 0) / Math.max(1, widths.length);
          placed.push({ points: pts, width: r3(avg), widths, color: { ...color } });
        } else {
          placed.push({ points: pts, width: r3(width), color: { ...color } });
        }
      }
      if (!finite) {
        // Overflow (absurd coordinates): treat like a missing character rather than writing NaN/Infinity.
        stats.missingOccurrences++;
        missing.set(g.char, (missing.get(g.char) ?? 0) + 1);
        continue;
      }
      // One id for the whole shaped unit (single letter or ligature like "th" / "sz").
      const characterId = nextCharacterId++;
      for (const ps of placed) page.strokes.push({ ...ps, characterId });
      const placedAny = placed.length > 0;
      if (placedAny || g.strokes.length === 0) stats.glyphsPlaced++;
    }

    // Merge letter parts, accents/dots, and tightly connected letters on this line
    // so export sees one writing unit (and fountain tip widths stay on that object).
    const lineStrokes = page.strokes.slice(lineStrokeFrom);
    if (lineStrokes.length) {
      const units = groupStrokesForExport(lineStrokes);
      for (const unit of units) {
        const id = nextCharacterId++;
        for (const s of unit) s.characterId = id;
      }
      stats.strokes += units.length;
    }
  }

  stats.pages = pages.length;
  if (!track) return { doc: { pages }, missing: [...missing.keys()], stats };

  placeBlanksBefore(Number.POSITIVE_INFINITY);
  const caret: CaretMap = {
    paras: caretParas,
    marginLeft: paper.marginLeft,
    rightEdge: paper.width - paper.marginRight,
    pitch: paper.pitch,
    firstLineY: paper.firstLineY,
  };
  return { doc: { pages }, missing: [...missing.keys()], stats, caret };
}
