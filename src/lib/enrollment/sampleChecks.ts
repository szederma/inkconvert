import type { Glyph, Stroke } from "@/lib/ink/types";

/** Total pen travel of a sample, in glyph units. */
export function inkLength(strokes: Stroke[]): number {
  let total = 0;
  for (const s of strokes) {
    for (let i = 1; i < s.length; i++) {
      total += Math.hypot(s[i]!.x - s[i - 1]!.x, s[i]!.y - s[i - 1]!.y);
    }
  }
  return total;
}

/** Plain letter under an accented one (í → i, Ő → O); null for plain letters, pairs and marks. */
export function baseLetterOf(char: string): string | null {
  if ([...char].length !== 1) return null;
  const base = char.normalize("NFD")[0];
  if (!base || base === char || !/\p{L}/u.test(base)) return null;
  return base;
}

function median(values: number[]): number | undefined {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const m = sorted.length >> 1;
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1]! + sorted[m]!) / 2;
}

/** Median ink per character, from any mix of new and saved samples. */
export function inkReference(samples: { char: string; strokes: Stroke[] }[]): Map<string, number> {
  const by = new Map<string, number[]>();
  for (const s of samples) {
    if (!s.strokes.length) continue;
    const list = by.get(s.char) ?? [];
    list.push(inkLength(s.strokes));
    by.set(s.char, list);
  }
  const out = new Map<string, number>();
  for (const [c, values] of by) out.set(c, median(values)!);
  return out;
}

/**
 * Samples that look like two letters written into one box (e.g. í and Í on top of each other).
 * Measured on real sheets, an accented letter uses at most ~1.6× the ink of its plain letter;
 * a box holding two letters uses ~3×.
 */
export function findOverwrittenSamples(glyphs: Glyph[], reference: Map<string, number>): Set<Glyph> {
  const flagged = new Set<Glyph>();
  for (const g of glyphs) {
    const base = baseLetterOf(g.char);
    const ref = base ? reference.get(base) : undefined;
    if (!ref || ref < 0.3) continue;
    const ink = inkLength(g.strokes);
    if (ink >= ref * 2.1 && ink - ref >= 1.2) flagged.add(g);
  }
  return flagged;
}

/** Stable identity of a sample's ink, so the same file uploaded twice doesn't add copies. */
export function sampleFingerprint(char: string, strokes: Stroke[]): string {
  const r = (n: number) => Math.round(n * 1000);
  const parts = strokes.map((s) => {
    const a = s[0]!;
    const m = s[s.length >> 1]!;
    const z = s[s.length - 1]!;
    return `${s.length}:${r(a.x)},${r(a.y)}:${r(m.x)},${r(m.y)}:${r(z.x)},${r(z.y)}`;
  });
  return `${char}|${parts.join(";")}`;
}

/** Plain-language note for boxes that held two letters on top of each other. */
export function describeOverwritten(flagged: Set<Glyph>, kept: Glyph[], sheetChars: string[]): string | null {
  if (!flagged.size) return null;
  const keptChars = new Set(kept.map((g) => g.char));
  const onSheet = new Set(sheetChars);
  const chars = [...new Set([...flagged].map((g) => g.char))];
  const emptyTwin = (c: string) => {
    const twin = caseTwinOf(c);
    return twin && onSheet.has(twin) && !keptChars.has(twin) ? twin : null;
  };
  const list = chars
    .map((c) => {
      const twin = emptyTwin(c);
      return twin ? `${c} (and the ${twin} boxes were empty)` : c;
    })
    .join(", ");
  const redo = [...new Set(chars.flatMap((c) => [c, emptyTwin(c)].filter((x): x is string => !!x)))];
  const redoList =
    redo.length > 1 ? `${redo.slice(0, -1).join(", ")} and ${redo[redo.length - 1]}` : redo[0]!;
  return `Some boxes look like two letters were written on top of each other: ${list}. We didn’t save those, so they can’t mix up your handwriting. On Handwriting, select ${redoList} and write each one in its own boxes.`;
}

/** Other case of a letter (í ↔ Í), or null when the letter has no case partner. */
export function caseTwinOf(char: string): string | null {
  if ([...char].length !== 1) return null;
  const lower = char.toLowerCase();
  const upper = char.toUpperCase();
  if (char === lower && upper !== char && [...upper].length === 1) return upper;
  if (char === upper && lower !== char && [...lower].length === 1) return lower;
  return null;
}
