import type { Stroke } from "@/lib/ink/types";

const r = (v: number) => Math.round(v * 1000) / 1000;

/** Compact smoothed SVG path in glyph units; drops points closer than ~1% of a line pitch. */
export function glyphThumbPath(
  strokes: Stroke[],
): { d: string; box: [number, number, number, number] } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const parts: string[] = [];
  for (const stroke of strokes ?? []) {
    if (!Array.isArray(stroke) || !stroke.length) continue;
    const pts: { x: number; y: number }[] = [];
    for (const p of stroke) {
      if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) continue;
      const last = pts[pts.length - 1];
      if (last && Math.hypot(p.x - last.x, p.y - last.y) < 0.012) continue;
      pts.push({ x: p.x, y: p.y });
    }
    const tail = stroke[stroke.length - 1];
    const kept = pts[pts.length - 1];
    if (tail && kept && Number.isFinite(tail.x) && (kept.x !== tail.x || kept.y !== tail.y)) {
      pts.push({ x: tail.x, y: tail.y });
    }
    if (!pts.length) continue;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    if (pts.length === 1) {
      parts.push(`M${r(pts[0]!.x)} ${r(pts[0]!.y)}h0.001`);
      continue;
    }
    let d = `M${r(pts[0]!.x)} ${r(pts[0]!.y)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      d += `Q${r(a.x)} ${r(a.y)} ${r((a.x + b.x) / 2)} ${r((a.y + b.y) / 2)}`;
    }
    const end = pts[pts.length - 1]!;
    d += `L${r(end.x)} ${r(end.y)}`;
    parts.push(d);
  }
  if (!parts.length) return null;
  return { d: parts.join(""), box: [r(minX), r(minY), r(maxX), r(maxY)] };
}
