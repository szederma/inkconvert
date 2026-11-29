import type { PageStroke } from "./types";

export type InkBounds = { minX: number; maxX: number; minY: number; maxY: number };

/** Upper bound for merging neighbours, so chained cursive joins can't swallow a whole line. */
export const MAX_GROUP_PATHS = 8;
export const MAX_GROUP_NODES = 480;

export function strokeBounds(strokes: readonly PageStroke[]): InkBounds | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let any = false;
  for (const s of strokes) {
    for (const p of s.points) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      any = true;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  return any ? { minX, maxX, minY, maxY } : null;
}

/** Geometry nodes the group will export as (1 move + 1 quad per point, min 2 per path). */
function groupNodes(g: readonly PageStroke[]): number {
  let n = 0;
  for (const s of g) n += Math.max(2, s.points.length + 1);
  return n;
}

function fitsOneObject(a: readonly PageStroke[], b: readonly PageStroke[]): boolean {
  return a.length + b.length <= MAX_GROUP_PATHS && groupNodes(a) + groupNodes(b) <= MAX_GROUP_NODES;
}

function medianWidth(strokes: readonly PageStroke[]): number {
  const ws = strokes.map((s) => s.width).filter((w) => Number.isFinite(w) && w > 0);
  if (!ws.length) return 2;
  ws.sort((a, b) => a - b);
  return ws[ws.length >> 1]!;
}

/** Closest distance from any path end of `a` to any ink point of `b`. */
function endToInkDistance(a: readonly PageStroke[], b: readonly PageStroke[]): number {
  let min = Infinity;
  for (const s of a) {
    if (!s.points.length) continue;
    for (const e of [s.points[0]!, s.points[s.points.length - 1]!]) {
      for (const t of b) {
        for (const q of t.points) {
          const d = Math.hypot(e.x - q.x, e.y - q.y);
          if (d < min) min = d;
        }
      }
    }
  }
  return min;
}

function area(b: InkBounds): number {
  return Math.max(1, b.maxX - b.minX) * Math.max(1, b.maxY - b.minY);
}

/** Small mark (dot, accent, umlaut, crossbar) sitting on or right above/below a letter. */
function isMarkOf(M: InkBounds, host: InkBounds, tip: number): boolean {
  const hostH = Math.max(1, host.maxY - host.minY);
  const markW = Math.max(1, M.maxX - M.minX);
  const markH = Math.max(1, M.maxY - M.minY);
  if (area(M) > area(host) * 0.35 || Math.max(markW, markH) > hostH * 0.6) return false;
  const cx = (M.minX + M.maxX) / 2;
  if (cx < host.minX - tip || cx > host.maxX + tip) return false;
  const ySep = M.maxY < host.minY ? host.minY - M.maxY : host.maxY < M.minY ? M.minY - host.maxY : 0;
  return ySep <= Math.max(tip * 4, hostH * 0.45);
}

/**
 * True when two ink groups are one writing unit: a dot/accent on its letter, or letters whose
 * ink actually touches (cursive join). Letters that are merely close stay separate.
 */
export function inkGroupsBelongTogether(a: readonly PageStroke[], b: readonly PageStroke[]): boolean {
  const A = strokeBounds(a);
  const B = strokeBounds(b);
  if (!A || !B) return false;
  const tip = Math.max(medianWidth(a), medianWidth(b));

  if (isMarkOf(A, B, tip) || isMarkOf(B, A, tip)) return true;

  const touch = Math.max(1.5, tip * 0.9);
  return endToInkDistance(a, b) <= touch || endToInkDistance(b, a) <= touch;
}

/** Strokes grouped by `characterId` in writing order; strokes without an id stay alone. */
export function groupByCharacterId(strokes: readonly PageStroke[]): PageStroke[][] {
  const groups: PageStroke[][] = [];
  const byId = new Map<number, PageStroke[]>();
  for (const s of strokes) {
    if (!s.points.length) continue;
    if (typeof s.characterId === "number") {
      const list = byId.get(s.characterId);
      if (list) list.push(s);
      else {
        const created = [s];
        byId.set(s.characterId, created);
        groups.push(created);
      }
      continue;
    }
    groups.push([s]);
  }
  return groups;
}

/**
 * Group by `characterId`, then merge accents/dots and touching letters into one writing unit,
 * never exceeding {@link MAX_GROUP_PATHS} / {@link MAX_GROUP_NODES} per object.
 */
export function groupStrokesForExport(strokes: readonly PageStroke[]): PageStroke[][] {
  return consolidateInkGroups(groupByCharacterId(strokes));
}

export function consolidateInkGroups(groups: readonly PageStroke[][]): PageStroke[][] {
  const out: PageStroke[][] = [];
  for (const g of groups) {
    const next = [...g];
    const prev = out[out.length - 1];
    if (prev && fitsOneObject(prev, next) && inkGroupsBelongTogether(prev, next)) {
      prev.push(...next);
      continue;
    }
    // A mark written after a following letter (e.g. dotting i later) can belong one step back.
    const prev2 = out[out.length - 2];
    if (prev2 && fitsOneObject(prev2, next) && isSmallMarkFor(next, prev2)) {
      prev2.push(...next);
      continue;
    }
    out.push(next);
  }
  return out;
}

function isSmallMarkFor(mark: readonly PageStroke[], host: readonly PageStroke[]): boolean {
  const M = strokeBounds(mark);
  const H = strokeBounds(host);
  if (!M || !H) return false;
  return isMarkOf(M, H, Math.max(medianWidth(mark), medianWidth(host)));
}
