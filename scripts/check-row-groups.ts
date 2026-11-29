import { allSheetCells, SHEET_LAYOUT } from "../src/lib/enrollment/charset";

const cells = allSheetCells(["en", "hu"]).filter((c) => c.kind !== "sentence");
const page1 = cells.filter((c) => c.page === 1);
const byY = new Map<string, typeof page1>();
for (const c of page1) {
  const k = c.labelY.toFixed(1);
  const list = byY.get(k) ?? [];
  list.push(c);
  byY.set(k, list);
}

console.log("layout", { cols: SHEET_LAYOUT.cols, groupCols: SHEET_LAYOUT.groupCols, midGutter: SHEET_LAYOUT.midGutter });
for (const [y, row] of [...byY.entries()].slice(0, 5)) {
  const left = row.filter((c) => c.x < SHEET_LAYOUT.width / 2).map((c) => `${c.char}${c.variantIndex + 1}`);
  const right = row.filter((c) => c.x >= SHEET_LAYOUT.width / 2).map((c) => `${c.char}${c.variantIndex + 1}`);
  console.log(`row y=${y} (${row.length}): ${left.join(" ")}  |  ${right.join(" ")}`);
}

const a = cells.filter((c) => c.char === "a");
console.log(
  "a samples",
  a.map((c) => `v${c.variantIndex}@x${c.x.toFixed(0)}`),
);
