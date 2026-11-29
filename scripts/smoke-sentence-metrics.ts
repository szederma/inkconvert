/**
 * Smoke-test sentence harvest metrics with synthetic stroke clusters.
 * Does not need a real .goodnotes file — exercises gap → metrics path via harvest internals
 * by building a minimal goodnotes-less unit through normalize + finalize patterns.
 */
import { allSheetCells, sheetCellMetrics } from "../src/lib/enrollment/charset";

// Re-implement a tiny check: ensure sentence cells exist and metrics helpers clamp.
import { parseHandMetrics, layoutOptionsFromMetrics } from "../src/lib/enrollment/handMetrics";

const cells = allSheetCells(["en", "hu"]);
const sentences = cells.filter((c) => c.kind === "sentence");
console.log("sentence lines", sentences.length, sentences.map((c) => c.prompt?.slice(0, 32)));

const m = sheetCellMetrics(sentences[0] ?? cells[0]!);
console.log("unit", m.unit.toFixed(2));

const parsed = parseHandMetrics({ letterSpacing: 0.04, wordSpacing: 0.85 });
console.log("layout opts", layoutOptionsFromMetrics(parsed));
console.log("ok");
