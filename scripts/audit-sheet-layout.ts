import { allSheetCells, SHEET_LAYOUT } from "../src/lib/enrollment/charset";

type Box = { id: string; page: number; x: number; y: number; w: number; h: number };

function overlap(a: Box, b: Box) {
  if (a.page !== b.page) return false;
  const ax2 = a.x + a.w;
  const ay2 = a.y + a.h;
  const bx2 = b.x + b.w;
  const by2 = b.y + b.h;
  const ix = Math.max(0, Math.min(ax2, bx2) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(ay2, by2) - Math.max(a.y, b.y));
  return ix > 0.5 && iy > 0.5;
}

const cells = allSheetCells(["en", "hu"]);
const boxes: Box[] = [];

for (const c of cells) {
  const labelH = c.kind === "sentence" ? SHEET_LAYOUT.sentenceLabelH : SHEET_LAYOUT.labelHeight;
  boxes.push({
    id: `${c.index}:label:${c.char}`,
    page: c.page,
    x: c.x,
    y: c.labelY,
    w: c.w,
    h: labelH,
  });
  boxes.push({
    id: `${c.index}:write:${c.char}`,
    page: c.page,
    x: c.x,
    y: c.y,
    w: c.w,
    h: c.h,
  });
  if (c.sectionStart) {
    boxes.push({
      id: `${c.index}:banner`,
      page: c.page,
      x: SHEET_LAYOUT.marginX,
      y: c.labelY - SHEET_LAYOUT.sectionGap - SHEET_LAYOUT.sectionHeaderH,
      w: SHEET_LAYOUT.width - SHEET_LAYOUT.marginX * 2,
      h: SHEET_LAYOUT.sectionHeaderH,
    });
  }
}

const hits: string[] = [];
for (let i = 0; i < boxes.length; i++) {
  for (let j = i + 1; j < boxes.length; j++) {
    if (overlap(boxes[i]!, boxes[j]!)) hits.push(`${boxes[i]!.id} <-> ${boxes[j]!.id} p${boxes[i]!.page}`);
  }
}

const byPage = new Map<number, typeof cells>();
for (const c of cells) {
  const list = byPage.get(c.page) ?? [];
  list.push(c);
  byPage.set(c.page, list);
}

console.log("cells", cells.length, "pages", [...byPage.keys()]);
const limit = SHEET_LAYOUT.height - SHEET_LAYOUT.marginBottom;
for (const [p, list] of [...byPage.entries()].sort((a, b) => a[0] - b[0])) {
  const bottoms = list.map((c) => c.y + c.h);
  const tops = list.map((c) => (c.sectionStart ? c.labelY - SHEET_LAYOUT.sectionHeaderH : c.labelY));
  const maxB = Math.max(...bottoms);
  console.log(
    "page",
    p,
    "n",
    list.length,
    "y",
    Math.min(...tops).toFixed(1),
    "->",
    maxB.toFixed(1),
    "limit",
    limit.toFixed(1),
    "overflow",
    maxB > limit + 0.5,
  );
  // Check header collision with page chrome
  const headerBottom = SHEET_LAYOUT.marginTop;
  const tooHigh = Math.min(...tops) < 70;
  if (tooHigh) console.log("  WARN content into page header");
}

console.log("overlaps", hits.length);
for (const h of hits.slice(0, 50)) console.log(h);

// Same-row vertical stack check: label bottom should equal write top
let stackBad = 0;
for (const c of cells) {
  const labelH = c.kind === "sentence" ? SHEET_LAYOUT.sentenceLabelH : SHEET_LAYOUT.labelHeight;
  if (Math.abs(c.labelY + labelH - c.y) > 0.01) {
    stackBad++;
    if (stackBad <= 5) console.log("stack gap", c.index, c.char, c.labelY, labelH, c.y);
  }
}
console.log("stackMismatch", stackBad);
