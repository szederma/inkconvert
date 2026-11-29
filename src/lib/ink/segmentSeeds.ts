/**
 * Seed runs over the text. Each character's look comes from (run.seed, index - run.origin),
 * so edits elsewhere shift runs without changing how existing letters look, and a selection
 * can be reshuffled on its own.
 */
export interface SegmentSeed {
  start: number;
  end: number;
  seed: number;
  /** Index that maps to offset 0 inside this run (defaults to 0 = absolute index). */
  origin?: number;
}

export function segmentAt(index: number, segments: readonly SegmentSeed[] | undefined): SegmentSeed | undefined {
  if (!segments?.length) return undefined;
  for (let i = segments.length - 1; i >= 0; i--) {
    const s = segments[i]!;
    if (index >= s.start && index < s.end) return s;
  }
  return undefined;
}

export function parseSegmentSeeds(raw: unknown): SegmentSeed[] {
  if (!Array.isArray(raw)) return [];
  const out: SegmentSeed[] = [];
  for (const item of raw.slice(0, 4000)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const start = Math.max(0, Math.floor(Number(o.start) || 0));
    const end = Math.max(start, Math.floor(Number(o.end) || 0));
    const seed = Math.max(0, Math.floor(Number(o.seed) || 0));
    const origin = Math.floor(Number(o.origin) || 0);
    if (end > start) out.push({ start, end, seed, origin });
  }
  return out;
}

function sorted(runs: SegmentSeed[]): SegmentSeed[] {
  return runs.filter((r) => r.end > r.start).sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Give [start, end) a fresh look; overlapping runs are trimmed but keep their origins. */
export function upsertSegmentSeed(
  existing: readonly SegmentSeed[],
  start: number,
  end: number,
  seed: number,
): SegmentSeed[] {
  if (end <= start) return [...existing];
  const next: SegmentSeed[] = [];
  for (const s of existing) {
    if (s.end <= start || s.start >= end) {
      next.push(s);
      continue;
    }
    if (s.start < start) next.push({ ...s, end: start });
    if (s.end > end) next.push({ ...s, start: end });
  }
  next.push({ start, end, seed, origin: start });
  return sorted(next);
}

function deleteRange(runs: readonly SegmentSeed[], a: number, b: number): SegmentSeed[] {
  const d = b - a;
  if (d <= 0) return [...runs];
  const out: SegmentSeed[] = [];
  for (const r of runs) {
    const origin = r.origin ?? 0;
    if (r.start < a) out.push({ ...r, end: Math.min(r.end, a) });
    if (r.end > b) {
      out.push({ ...r, start: Math.max(r.start, b) - d, end: r.end - d, origin: origin - d });
    }
  }
  return sorted(out);
}

function insertAt(runs: readonly SegmentSeed[], p: number, n: number, freshSeed: number): SegmentSeed[] {
  if (n <= 0) return [...runs];
  const out: SegmentSeed[] = [];
  let absorbed = false;
  for (const r of runs) {
    const origin = r.origin ?? 0;
    if (r.end <= p) {
      // Typing at the end of a run continues it: new letters get fresh offsets, old ones keep theirs.
      if (r.end === p && !absorbed) {
        out.push({ ...r, end: r.end + n });
        absorbed = true;
      } else out.push(r);
    } else if (r.start >= p) {
      out.push({ ...r, start: r.start + n, end: r.end + n, origin: origin + n });
    } else {
      out.push({ ...r, end: p });
      out.push({ ...r, start: p + n, end: r.end + n, origin: origin + n });
    }
  }
  if (!absorbed) out.push({ start: p, end: p + n, seed: runs.length ? freshSeed : 0, origin: p });
  return sorted(out);
}

/** Carry runs across an edit (common prefix/suffix diff), so untouched letters keep their look. */
export function applyTextEdit(
  runs: readonly SegmentSeed[],
  prevText: string,
  nextText: string,
  freshSeed: number,
): SegmentSeed[] {
  if (prevText === nextText) return [...runs];
  const max = Math.min(prevText.length, nextText.length);
  let p = 0;
  while (p < max && prevText.charCodeAt(p) === nextText.charCodeAt(p)) p++;
  let s = 0;
  while (
    s < max - p &&
    prevText.charCodeAt(prevText.length - 1 - s) === nextText.charCodeAt(nextText.length - 1 - s)
  ) {
    s++;
  }
  const removedEnd = prevText.length - s;
  const inserted = nextText.length - s - p;
  return insertAt(deleteRange(runs, p, removedEnd), p, inserted, freshSeed);
}

/** Starting runs for a text: one run that reproduces the default absolute-index look. */
export function initialSegmentSeeds(text: string): SegmentSeed[] {
  return text.length ? [{ start: 0, end: text.length, seed: 0, origin: 0 }] : [];
}
