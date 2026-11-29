/**
 * Goodnotes 6 stroke records (content of `notes/<notesId>`).
 *
 * The file is a length-delimited stream of (header, body) record pairs:
 * - header: 1 uuid · 2 version stamp {1 counter, 2 rand u32} · 3 deleted · 8 device id (u64) ·
 *   9 per-device sequence number · 14 constant 5381 · 16 schema (24)
 * - body: 7 { 1 uuid · 2 LZ4 "bv41" frame of a tpl geometry blob · 4 colour {1..4 f32 rgba,
 *   zero components omitted} · 6, 9, 20 empty · 7 {1 {1 z index, 2 rand u32}} · 14 deleted ·
 *   15 version stamp (same as header) · 21 schema }
 *
 * Geometry tpl signatures (write uses uniform {@link STROKE_SIG}):
 * - uniform: `vuA(v)A(S(uu))A(S(uuuu))[vA(f)]`
 * - pressure: `vA(v)A(u)A(u)…` or `vuA(v)A(u)A(u)…` (per-point half-widths)
 * - pencil: `vuA(v)A(S(uuuuu))A(S(uuuuuuuuuuu))…`
 */
import { bytesEqual, f32Bytes, readF32 } from './bytes';
import { lz4FrameDecode, lz4FrameEncode } from './lz4';
import * as pb from './protobuf';
import { tplDecode, tplEncode, type TplValue } from './tpl';

/** Uniform ballpoint / marker / highlighter (what we write). */
export const STROKE_SIG = 'vuA(v)A(S(uu))A(S(uuuu))vA(f)';
/** Older uniform without trailing visibility/widths. */
export const STROKE_SIG_OLD = 'vuA(v)A(S(uu))A(S(uuuu))';
/** Pressure pen (Apple Pencil / fountain): interleaved float arrays. */
export const PRESSURE_SIG = 'vA(v)A(u)A(u)A(v)A(v)A(u)A(u)A(u)A(u)A(v)';

export interface VersionStamp {
  counter: number;
  rand: number;
}

export interface StrokeGeometry {
  version: number;
  width: number;
  nodeTypes: number[];
  starts: [number, number][];
  quads: [number, number, number, number][];
  tail: number;
  /** Per-node tip widths (one per nodeTypes entry) for fountain/brush, or empty. */
  widths: number[];
  /** Decoded pressure-pen half-widths: 1 per move, then control+end per quad. */
  pressureRadii?: number[];
}

export interface StrokeRecord {
  uuid: string;
  clock: VersionStamp;
  deleted: boolean;
  /** u64 device id, copied from the template. */
  device: bigint;
  seq: number;
  /** Header field 14, observed constant 5381. */
  f14: number;
  schema: number;
  color: [number, number, number, number];
  z: { index: number; rand: number };
  geometry: StrokeGeometry;
}

// ---- version stamp ---------------------------------------------------------------------------

function decodeStamp(b: Uint8Array): VersionStamp {
  const m = pb.parse(b);
  return { counter: pb.getNumber(m, 1) ?? 0, rand: pb.getNumber(m, 2) ?? 0 };
}
function encodeStamp(c: VersionStamp): pb.Message {
  const o: pb.Message = [];
  if (c.counter) o.push(pb.varint(1, c.counter));
  if (c.rand) o.push(pb.varint(2, c.rand));
  return o;
}

// ---- geometry --------------------------------------------------------------------------------

export function encodeGeometry(g: StrokeGeometry): Uint8Array {
  // GoodNotes hides the whole page if the trailing A(f) is non-empty, and pressure-signature
  // strokes need outline arrays we can't synthesise. Always write uniform with an empty A(f);
  // variable tips are exported as several constant-width objects instead.
  const values: TplValue[] = [g.version, g.width, g.nodeTypes, g.starts, g.quads, g.tail, []];
  return lz4FrameEncode(tplEncode({ sig: STROKE_SIG, values }));
}

/**
 * Pressure-pen layout: node flags + flat float arrays.
 * Older: move `(x,y,r)`, segment `(cx,cy,cr,ex,ey,er)`.
 * Newer (`defaultR` set): half-width only when flag bit 1 is set; otherwise `defaultR`.
 * Flag bit 0 = quad vs move; bit 2 adds trailing floats (ignored for path).
 */
function pressureToGeometry(
  flags: number[],
  start: number[],
  seg: number[],
  defaultR?: number,
): StrokeGeometry {
  const newer = defaultR !== undefined;
  const starts: [number, number][] = [];
  const quads: [number, number, number, number][] = [];
  const nodeTypes: number[] = [];
  /** Half-widths: 1 per move, then control+end per quad (same order as encode). */
  const pressureRadii: number[] = [];
  let si = 0;
  let gi = 0;
  let sumW = 0;
  let nW = 0;

  for (const flag of flags) {
    const extra = (flag & 4) !== 0;
    const own = !newer || (flag & 2) !== 0;
    if ((flag & 1) === 0) {
      if (si + 2 > start.length) throw new Error('stroke: pressure move overrun');
      const x = start[si]!;
      const y = start[si + 1]!;
      let r: number;
      if (newer) {
        r = own ? start[si + 2]! : defaultR!;
        si += (own ? 3 : 2) + (extra ? 1 : 0);
      } else {
        if (si + 3 > start.length) throw new Error('stroke: pressure move overrun');
        r = start[si + 2]!;
        si += 3 + (extra ? 1 : 0);
      }
      starts.push([x, y]);
      nodeTypes.push(0);
      pressureRadii.push(r);
      const w = 2 * r;
      if (Number.isFinite(w) && w > 0) {
        sumW += w;
        nW++;
      }
    } else {
      let cx: number;
      let cy: number;
      let cr: number;
      let ex: number;
      let ey: number;
      let er: number;
      if (!newer) {
        if (gi + 6 > seg.length) throw new Error('stroke: pressure segment overrun');
        cx = seg[gi]!;
        cy = seg[gi + 1]!;
        cr = seg[gi + 2]!;
        ex = seg[gi + 3]!;
        ey = seg[gi + 4]!;
        er = seg[gi + 5]!;
        gi += 6 + (extra ? 3 : 0);
      } else if (own) {
        if (gi + 6 > seg.length) throw new Error('stroke: pressure segment overrun');
        cx = seg[gi]!;
        cy = seg[gi + 1]!;
        ex = seg[gi + 2]!;
        ey = seg[gi + 3]!;
        cr = seg[gi + 4]!;
        er = seg[gi + 5]!;
        gi += 6 + (extra ? 3 : 0);
      } else {
        if (gi + 4 > seg.length) throw new Error('stroke: pressure segment overrun');
        cx = seg[gi]!;
        cy = seg[gi + 1]!;
        ex = seg[gi + 2]!;
        ey = seg[gi + 3]!;
        cr = er = defaultR!;
        gi += 4 + (extra ? 3 : 0);
      }
      quads.push([cx, cy, ex, ey]);
      nodeTypes.push(1);
      pressureRadii.push(cr, er);
      const w = cr + er;
      if (Number.isFinite(w) && w > 0) {
        sumW += w;
        nW++;
      }
    }
  }

  return {
    version: 2,
    width: nW > 0 ? sumW / nW : 1.5,
    nodeTypes,
    starts,
    quads,
    tail: 1,
    widths: [],
    pressureRadii,
  };
}

function pencilToGeometry(values: TplValue[]): StrokeGeometry {
  const width = Number(values[1]) || 1.5;
  const flags = values[2] as number[];
  const moveRows = values[3] as number[][];
  const segRows = values[4] as number[][];
  const starts: [number, number][] = moveRows.map((s) => [Number(s[0]), Number(s[1])]);
  const quads: [number, number, number, number][] = segRows.map((s) => [
    Number(s[1]),
    Number(s[2]),
    Number(s[6]),
    Number(s[7]),
  ]);
  return {
    version: 2,
    width,
    nodeTypes: flags.map((f) => ((f & 1) === 0 ? 0 : 1)),
    starts,
    quads,
    tail: 1,
    widths: [],
  };
}

function uniformToGeometry(values: TplValue[], hasTail: boolean): StrokeGeometry {
  const version = Number(values[0]) || 2;
  const width = Number(values[1]) || 1.5;
  const nodeTypes = values[2] as number[];
  const starts = values[3] as [number, number][];
  const quads = values[4] as [number, number, number, number][];
  const tail = hasTail ? Number(values[5]) || 1 : 1;
  const widths = hasTail ? ((values[6] as number[]) ?? []) : [];
  return { version, width, nodeTypes, starts, quads, tail, widths };
}

export function decodeGeometry(frame: Uint8Array): StrokeGeometry {
  const t = tplDecode(lz4FrameDecode(frame));
  const { sig, values } = t;

  // Pressure (older): no leading default width.
  if (sig.startsWith('vA(v)A(u)A(u)')) {
    return pressureToGeometry(values[1] as number[], values[2] as number[], values[3] as number[]);
  }
  // Pressure (newer): leading default half-width.
  if (sig.startsWith('vuA(v)A(u)A(u)')) {
    return pressureToGeometry(
      values[2] as number[],
      values[3] as number[],
      values[4] as number[],
      Number(values[1]),
    );
  }
  // Pencil.
  if (sig.startsWith('vuA(v)A(S(uuuuu))A(S(uuuuuuuuuuu))')) {
    return pencilToGeometry(values);
  }
  // Uniform (current + older without trailing fields).
  if (sig === STROKE_SIG || sig.startsWith(STROKE_SIG_OLD)) {
    return uniformToGeometry(values, sig === STROKE_SIG || sig.includes('vA(f)'));
  }

  throw new Error('stroke: unsupported geometry signature ' + sig);
}

const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

/**
 * Map per-point tip widths onto geometry nodes (1 move + N quads).
 * Empty when every tip equals the base width (true ballpoint / fineliner).
 */
function nodeWidthsForPolyline(
  points: readonly { x: number; y: number }[],
  quadCount: number,
  baseWidth: number,
  pointWidths?: readonly number[],
): number[] {
  const nodeCount = 1 + quadCount;
  if (!pointWidths || pointWidths.length !== points.length) return [];
  const wAt = (i: number) => {
    const w = pointWidths[i];
    return typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : baseWidth;
  };
  const n = points.length;
  const out: number[] = [wAt(0)];
  if (n === 1) {
    out.push(wAt(0));
  } else {
    // Mirrors polylineToGeometry’s midpoint construction.
    out.push((wAt(0) + wAt(1)) / 2);
    for (let i = 1; i < n - 1; i++) out.push((wAt(i) + wAt(i + 1)) / 2);
    out.push(wAt(n - 1));
  }
  // Defensive: keep length aligned with nodes even if point count was odd.
  while (out.length < nodeCount) out.push(baseWidth);
  if (out.length > nodeCount) out.length = nodeCount;
  // Skip writing when variation is negligible — GoodNotes then uses base width.
  const lo = Math.min(...out);
  const hi = Math.max(...out);
  if (hi <= 0 || (hi - lo) / hi < 0.04) return [];
  return out;
}

/**
 * Raw polyline → one moveTo + quadratic segments through the midpoints of consecutive points
 * (each input point except the first and last becomes a control point). Straight end pieces use
 * their own midpoint as control. A single point becomes a zero-length segment (a dot).
 *
 * Optional `pointWidths` (same length as `points`) become per-node tip widths for fountain/brush.
 */
export function polylineToGeometry(
  points: readonly { x: number; y: number }[],
  width: number,
  pointWidths?: readonly number[],
): StrokeGeometry {
  if (points.length === 0) throw new Error('stroke: empty polyline');
  const p = points;
  const n = p.length;
  const quads: [number, number, number, number][] = [];
  const q = (c: { x: number; y: number }, e: { x: number; y: number }) => quads.push([c.x, c.y, e.x, e.y]);
  if (n === 1) q(p[0]!, p[0]!);
  else {
    let cur = mid(p[0]!, p[1]!);
    q(mid(p[0]!, cur), cur);
    for (let i = 1; i < n - 1; i++) {
      const next = mid(p[i]!, p[i + 1]!);
      q(p[i]!, next);
      cur = next;
    }
    q(mid(cur, p[n - 1]!), p[n - 1]!);
  }
  return {
    version: 2,
    width,
    nodeTypes: [0, ...quads.map(() => 1)],
    starts: [[p[0]!.x, p[0]!.y]],
    quads,
    tail: 1,
    widths: nodeWidthsForPolyline(p, quads.length, width, pointWidths),
  };
}

export type GeometryPath = {
  points: readonly { x: number; y: number }[];
  width: number;
  /** Per-point tip widths for fountain / brush (same length as points). */
  pointWidths?: readonly number[];
};

/**
 * Several pen-down paths → one GoodNotes stroke geometry (multiple moves).
 * Used so a multi-stroke letter (t, i, accents…) is one lasso-selectable object,
 * while fountain/brush tip widths stay on the nodes of each path.
 */
export function polylinesToGeometry(paths: readonly GeometryPath[], width?: number): StrokeGeometry {
  const usable = paths.filter((path) => path.points.length > 0);
  if (!usable.length) throw new Error('stroke: empty polylines');
  if (usable.length === 1) {
    const only = usable[0]!;
    return polylineToGeometry(only.points, width ?? only.width, only.pointWidths);
  }

  const nodeTypes: number[] = [];
  const starts: [number, number][] = [];
  const quads: [number, number, number, number][] = [];
  const widths: number[] = [];
  let widthSum = 0;
  let widthN = 0;
  let anyVariable = false;

  for (const path of usable) {
    const part = polylineToGeometry(path.points, path.width, path.pointWidths);
    nodeTypes.push(...part.nodeTypes);
    starts.push(...part.starts);
    quads.push(...part.quads);
    if (part.widths.length) {
      anyVariable = true;
      widths.push(...part.widths);
    } else {
      // Keep node/width alignment when only some paths are expressive.
      for (let i = 0; i < part.nodeTypes.length; i++) widths.push(path.width);
    }
    if (Number.isFinite(path.width) && path.width > 0) {
      widthSum += path.width;
      widthN++;
    }
  }

  return {
    version: 2,
    width: width ?? (widthN > 0 ? widthSum / widthN : usable[0]!.width),
    nodeTypes,
    starts,
    quads,
    tail: 1,
    widths: anyVariable ? widths : [],
  };
}

function quadAt(
  p0: { x: number; y: number },
  c: { x: number; y: number },
  p1: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y,
  };
}

/**
 * Recover a curved polyline that matches what GoodNotes draws.
 * Samples each quadratic segment (not just control points) so enrolled glyphs keep
 * the user’s natural curves instead of looking like straight-line geometry.
 */
export function geometryToPolyline(g: StrokeGeometry): { x: number; y: number; p?: number }[] {
  if (!g.starts.length) return [];

  const meanW = g.width > 0 ? g.width : 1.5;
  const relP = (half: number | undefined) => {
    if (half == null || !Number.isFinite(half)) return undefined;
    return Math.max(0.05, Math.min(3, (2 * half) / meanW));
  };
  const R = g.pressureRadii;
  const pts: { x: number; y: number; p?: number }[] = [];

  let si = 0;
  let qi = 0;
  let ri = 0;
  let cur: { x: number; y: number } | null = null;
  let curP: number | undefined;

  const push = (p: { x: number; y: number }, pr?: number) => {
    const last = pts[pts.length - 1];
    if (last && Math.hypot(last.x - p.x, last.y - p.y) < 1e-4) return;
    pts.push({ x: p.x, y: p.y, p: pr });
  };

  for (const t of g.nodeTypes) {
    if ((t & 1) === 0) {
      const [x, y] = g.starts[si++]!;
      cur = { x, y };
      curP = relP(R?.[ri++]);
      push(cur, curP);
    } else {
      const [cx, cy, ex, ey] = g.quads[qi++]!;
      const c = { x: cx, y: cy };
      const end = { x: ex, y: ey };
      const cP = relP(R?.[ri++]);
      const eP = relP(R?.[ri++]);
      if (!cur) {
        cur = { x: cx, y: cy };
        push(cur, cP);
      }
      const chord = Math.hypot(end.x - cur.x, end.y - cur.y);
      const via = Math.hypot(c.x - cur.x, c.y - cur.y) + Math.hypot(end.x - c.x, end.y - c.y);
      const len = Math.max(chord, via * 0.5);
      // Dense sampling so enrollment keeps micro-curves from the user’s pen.
      const steps = Math.max(3, Math.min(28, Math.ceil(len / 2.2)));
      for (let s = 1; s <= steps; s++) {
        const u = s / steps;
        const p = quadAt(cur, c, end, u);
        const pr =
          typeof cP === "number" && typeof eP === "number"
            ? cP + (eP - cP) * u
            : (eP ?? cP ?? curP);
        push(p, pr);
      }
      cur = end;
      curP = eP ?? curP;
    }
  }

  return pts;
}

/** Split multi-path geometry back into separate polylines (one per move). */
export function geometryToPolylines(g: StrokeGeometry): { x: number; y: number; p?: number }[][] {
  if (!g.starts.length) return [];
  if (g.starts.length <= 1) {
    const all = geometryToPolyline(g);
    return all.length ? [all] : [];
  }

  const meanW = g.width > 0 ? g.width : 1.5;
  const relP = (half: number | undefined) => {
    if (half == null || !Number.isFinite(half)) return undefined;
    return Math.max(0.05, Math.min(3, (2 * half) / meanW));
  };
  const R = g.pressureRadii;
  const out: { x: number; y: number; p?: number }[][] = [];
  let si = 0;
  let qi = 0;
  let ri = 0;
  let cur: { x: number; y: number } | null = null;
  let curP: number | undefined;
  let bucket: { x: number; y: number; p?: number }[] = [];

  const push = (p: { x: number; y: number }, pr?: number) => {
    const last = bucket[bucket.length - 1];
    if (last && Math.hypot(last.x - p.x, last.y - p.y) < 1e-4) return;
    bucket.push({ x: p.x, y: p.y, p: pr });
  };

  for (const t of g.nodeTypes) {
    if ((t & 1) === 0) {
      if (bucket.length) out.push(bucket);
      bucket = [];
      const [x, y] = g.starts[si++]!;
      cur = { x, y };
      curP = relP(R?.[ri++]);
      push(cur, curP);
    } else {
      const [cx, cy, ex, ey] = g.quads[qi++]!;
      const c = { x: cx, y: cy };
      const end = { x: ex, y: ey };
      const cP = relP(R?.[ri++]);
      const eP = relP(R?.[ri++]);
      if (!cur) {
        cur = { x: cx, y: cy };
        push(cur, cP);
      }
      const chord = Math.hypot(end.x - cur.x, end.y - cur.y);
      const via = Math.hypot(c.x - cur.x, c.y - cur.y) + Math.hypot(end.x - c.x, end.y - c.y);
      const len = Math.max(chord, via * 0.5);
      const steps = Math.max(3, Math.min(28, Math.ceil(len / 2.2)));
      for (let s = 1; s <= steps; s++) {
        const u = s / steps;
        const p = quadAt(cur, c, end, u);
        const pr =
          typeof cP === 'number' && typeof eP === 'number'
            ? cP + (eP - cP) * u
            : (eP ?? cP ?? curP);
        push(p, pr);
      }
      cur = end;
      curP = eP ?? curP;
    }
  }
  if (bucket.length) out.push(bucket);
  return out;
}

/** SVG path data of any stroke geometry. */
export function geometryToSvgPath(g: StrokeGeometry): string {
  let si = 0;
  let qi = 0;
  let d = '';
  const r = (x: number) => +x.toFixed(3);
  for (const t of g.nodeTypes) {
    if ((t & 1) === 0) {
      const [x, y] = g.starts[si++]!;
      d += `M${r(x)} ${r(y)}`;
    } else {
      const [cx, cy, x, y] = g.quads[qi++]!;
      d += `Q${r(cx)} ${r(cy)} ${r(x)} ${r(y)}`;
    }
  }
  return d;
}

// ---- records ---------------------------------------------------------------------------------

export function encodeStrokeHeader(s: StrokeRecord): Uint8Array {
  const o: pb.Message = [pb.str(1, s.uuid), pb.msg(2, encodeStamp(s.clock))];
  if (s.deleted) o.push(pb.varint(3, 1));
  if (s.device) o.push(pb.varint(8, s.device));
  if (s.seq) o.push(pb.varint(9, s.seq));
  if (s.f14) o.push(pb.varint(14, s.f14));
  if (s.schema) o.push(pb.varint(16, s.schema));
  return pb.encode(o);
}

export function encodeStrokeBody(s: StrokeRecord): Uint8Array {
  const col: pb.Message = [];
  s.color.forEach((c, k) => {
    if (c !== 0) col.push(pb.fixed32(k + 1, f32Bytes(c)));
  });
  const z: pb.Message = [];
  if (s.z.index) z.push(pb.varint(1, s.z.index));
  if (s.z.rand) z.push(pb.varint(2, s.z.rand));
  const empty = new Uint8Array(0);
  const o: pb.Message = [
    pb.str(1, s.uuid),
    pb.bytes(2, encodeGeometry(s.geometry)),
    pb.msg(4, col),
    pb.bytes(6, empty),
    pb.msg(7, [pb.msg(1, z)]),
    pb.bytes(9, empty),
  ];
  if (s.deleted) o.push(pb.varint(14, 1));
  o.push(pb.msg(15, encodeStamp(s.clock)), pb.bytes(20, empty));
  if (s.schema) o.push(pb.varint(21, s.schema));
  return pb.encode([pb.msg(7, o)]);
}

export function decodeStrokeRecord(header: Uint8Array, body: Uint8Array): StrokeRecord {
  const h = pb.parse(header);
  const outer = pb.parse(body);
  if (outer.length !== 1 || outer[0].n !== 7 || outer[0].wt !== 2) {
    throw new Error('stroke: record body is not a stroke (field 7)');
  }
  const b = pb.parse(outer[0].v);
  const uuid = pb.getString(h, 1) ?? '';
  if (pb.getString(b, 1) !== uuid) throw new Error('stroke: header/body uuid mismatch');
  const colM = pb.getMessage(b, 4) ?? [];
  const color = [1, 2, 3, 4].map((n) => {
    const f = pb.get(colM, n);
    return f && f.wt === 5 ? readF32(f.v) : 0;
  }) as [number, number, number, number];
  const zOuter = pb.getMessage(b, 7) ?? [];
  const zm = pb.getMessage(zOuter, 1) ?? [];
  const clock = decodeStamp(pb.getBytes(h, 2) ?? new Uint8Array(0));
  return {
    uuid,
    clock,
    deleted: (pb.getNumber(h, 3) ?? 0) !== 0,
    device: pb.getVarint(h, 8) ?? 0n,
    seq: pb.getNumber(h, 9) ?? 0,
    f14: pb.getNumber(h, 14) ?? 0,
    schema: pb.getNumber(h, 16) ?? 0,
    color,
    z: { index: pb.getNumber(zm, 1) ?? 0, rand: pb.getNumber(zm, 2) ?? 0 },
    geometry: decodeGeometry(pb.getBytes(b, 2) ?? new Uint8Array(0)),
  };
}

export interface RawRecordPair {
  header: Uint8Array;
  body: Uint8Array;
}

export function splitNotesFile(buf: Uint8Array): RawRecordPair[] {
  const recs = pb.parseStream(buf);
  // Tolerate a trailing orphan header (some exports) instead of failing the whole page.
  const n = recs.length - (recs.length % 2);
  const out: RawRecordPair[] = [];
  for (let i = 0; i < n; i += 2) out.push({ header: recs[i]!, body: recs[i + 1]! });
  return out;
}

/**
 * Decode stroke records from a notes stream. Non-stroke objects and
 * unreadable geometry are skipped so one odd item cannot block enrollment.
 */
export function decodeNotesFile(buf: Uint8Array): StrokeRecord[] {
  const out: StrokeRecord[] = [];
  for (const r of splitNotesFile(buf)) {
    try {
      const outer = pb.parse(r.body);
      if (outer.length !== 1 || outer[0]!.n !== 7 || outer[0]!.wt !== 2) continue;
      out.push(decodeStrokeRecord(r.header, r.body));
    } catch {
      // Skip shapes / stickers / unknown geometry — keep parsing the rest.
    }
  }
  return out;
}

export function encodeNotesFile(pairs: readonly RawRecordPair[]): Uint8Array {
  return pb.encodeStream(pairs.flatMap((p) => [p.header, p.body]));
}

export function strokeToRaw(s: StrokeRecord): RawRecordPair {
  return { header: encodeStrokeHeader(s), body: encodeStrokeBody(s) };
}

/** True if re-encoding the decoded record reproduces the header byte for byte. */
export function headerRoundTrips(raw: RawRecordPair): boolean {
  return bytesEqual(encodeStrokeHeader(decodeStrokeRecord(raw.header, raw.body)), raw.header);
}
