/** Where each typed character landed on the page — powers the on-page cursor, clicks, and selection. */

export interface CaretBox {
  /** Start index in the normalized source text. */
  i: number;
  /** Characters covered (ligatures cover more than one). */
  len: number;
  page: number;
  x0: number;
  x1: number;
  /** Ruled baseline (without jitter) in canvas units. */
  baseY: number;
  /** Ink height above the baseline in canvas units. */
  h: number;
  /** Visual (wrapped) line id — boxes on the same id share a row. */
  row: number;
}

export interface CaretPara {
  start: number;
  /** Exclusive end (index of the newline or text end). */
  end: number;
  boxes: CaretBox[];
  /** Ruled slot for paragraphs without ink (blank lines). */
  blank?: { page: number; baseY: number };
  /** Width of one typed space in canvas units for this paragraph. */
  spacePx: number;
}

export interface CaretMap {
  paras: CaretPara[];
  marginLeft: number;
  rightEdge: number;
  pitch: number;
  firstLineY: number;
}

export interface CaretPos {
  page: number;
  x: number;
  baseY: number;
  h: number;
}

function paraAt(map: CaretMap, index: number): CaretPara | undefined {
  const { paras } = map;
  for (const p of paras) {
    if (index >= p.start && index <= p.end) return p;
  }
  return paras[paras.length - 1];
}

export function caretAt(map: CaretMap, index: number): CaretPos {
  const fallbackH = map.pitch * 0.75;
  const p = paraAt(map, index);
  if (!p) {
    return { page: 0, x: map.marginLeft, baseY: map.firstLineY, h: fallbackH };
  }
  if (!p.boxes.length) {
    const slot = p.blank ?? { page: 0, baseY: map.firstLineY };
    const x = Math.min(map.rightEdge, map.marginLeft + Math.max(0, index - p.start) * p.spacePx);
    return { page: slot.page, x, baseY: slot.baseY, h: fallbackH };
  }

  for (const b of p.boxes) {
    if (index >= b.i && index < b.i + b.len) {
      const t = (index - b.i) / Math.max(1, b.len);
      return { page: b.page, x: b.x0 + (b.x1 - b.x0) * t, baseY: b.baseY, h: b.h };
    }
  }

  let before: CaretBox | undefined;
  for (const b of p.boxes) {
    if (b.i + b.len <= index) before = b;
  }
  if (!before) {
    const first = p.boxes[0]!;
    const x = Math.max(map.marginLeft, first.x0 - (first.i - index) * p.spacePx);
    return { page: first.page, x, baseY: first.baseY, h: first.h };
  }
  const gap = index - (before.i + before.len);
  const x = Math.min(map.rightEdge, before.x1 + gap * p.spacePx);
  return { page: before.page, x, baseY: before.baseY, h: before.h };
}

/** Text index closest to a point on a page (canvas units). */
export function indexAt(map: CaretMap, page: number, x: number, y: number): number {
  type Row = { baseY: number; boxes: CaretBox[]; para: CaretPara; lastRowOfPara: boolean };
  const rows: Row[] = [];
  const blanks: { baseY: number; para: CaretPara }[] = [];

  for (const p of map.paras) {
    if (!p.boxes.length) {
      if (p.blank && p.blank.page === page) blanks.push({ baseY: p.blank.baseY, para: p });
      continue;
    }
    const byRow = new Map<number, CaretBox[]>();
    for (const b of p.boxes) {
      if (b.page !== page) continue;
      const list = byRow.get(b.row) ?? [];
      list.push(b);
      byRow.set(b.row, list);
    }
    const lastRow = p.boxes[p.boxes.length - 1]!.row;
    for (const [row, boxes] of byRow) {
      rows.push({ baseY: boxes[0]!.baseY, boxes, para: p, lastRowOfPara: row === lastRow });
    }
  }

  // Click target is the ruled line whose writing band contains y (band sits above the baseline).
  const bandY = (baseY: number) => baseY - map.pitch * 0.35;
  let best: { d: number; row?: Row; blank?: { baseY: number; para: CaretPara } } = { d: Infinity };
  for (const r of rows) {
    const d = Math.abs(y - bandY(r.baseY));
    if (d < best.d) best = { d, row: r };
  }
  for (const b of blanks) {
    const d = Math.abs(y - bandY(b.baseY));
    if (d < best.d) best = { d, blank: b };
  }

  if (best.blank) return best.blank.para.start;
  if (!best.row) {
    const last = map.paras[map.paras.length - 1];
    return last ? last.end : 0;
  }

  const { boxes, para, lastRowOfPara } = best.row;
  const first = boxes[0]!;
  if (x <= first.x0) return first.i;
  let prev: CaretBox | undefined;
  for (const b of boxes) {
    if (x < b.x0 && prev) {
      // In the gap between two letters (usually a space): snap to the nearer edge.
      return x - prev.x1 < b.x0 - x ? prev.i + prev.len : b.i;
    }
    if (x < b.x1) {
      if (b.len <= 1) return x < (b.x0 + b.x1) / 2 ? b.i : b.i + 1;
      const t = (x - b.x0) / Math.max(1e-6, b.x1 - b.x0);
      return b.i + Math.round(t * b.len);
    }
    prev = b;
  }
  const last = boxes[boxes.length - 1]!;
  return lastRowOfPara ? para.end : last.i + last.len;
}

export interface SelectionRect {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Highlight rectangles for [start, end), merged per visual line. */
export function selectionRects(map: CaretMap, start: number, end: number): SelectionRect[] {
  if (end <= start) return [];
  const out: SelectionRect[] = [];
  for (const p of map.paras) {
    if (p.end < start || p.start >= end) continue;
    let cur: { page: number; row: number; x0: number; x1: number; top: number; bottom: number } | null = null;
    const flush = () => {
      if (cur) out.push({ page: cur.page, x: cur.x0, y: cur.top, w: cur.x1 - cur.x0, h: cur.bottom - cur.top });
      cur = null;
    };
    for (const b of p.boxes) {
      if (b.i + b.len <= start || b.i >= end) continue;
      const top = b.baseY - Math.max(b.h, map.pitch * 0.7);
      const bottom = b.baseY + map.pitch * 0.22;
      if (cur && cur.page === b.page && cur.row === b.row) {
        cur.x1 = Math.max(cur.x1, b.x1);
        cur.top = Math.min(cur.top, top);
        cur.bottom = Math.max(cur.bottom, bottom);
      } else {
        flush();
        cur = { page: b.page, row: b.row, x0: b.x0, x1: b.x1, top, bottom };
      }
    }
    flush();
  }
  return out;
}

/** Index one ruled line above/below the caret, keeping the horizontal position. */
export function indexVertical(map: CaretMap, index: number, dir: -1 | 1): number {
  const pos = caretAt(map, index);
  const targetY = pos.baseY + dir * map.pitch - map.pitch * 0.35;
  const next = indexAt(map, pos.page, pos.x, targetY);
  if (next !== index) return next;
  // Crossing a page boundary: jump to the neighbouring page’s first/last line.
  const pageNext = pos.page + dir;
  if (pageNext < 0) return 0;
  const y = dir > 0 ? map.firstLineY - map.pitch * 0.35 : Infinity;
  const crossed = indexAt(map, pageNext, pos.x, dir > 0 ? y : 1e9);
  return crossed;
}
