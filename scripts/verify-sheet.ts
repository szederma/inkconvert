import { writeFileSync, mkdirSync } from "fs";
import { buildCalibrationGoodnotes, sheetMeta } from "../src/lib/enrollment/buildSheet";
import { readGoodnotes } from "../src/lib/ink/goodnotes";
import { readZip, entryData } from "../src/lib/ink/goodnotes/zip";
import { parseEvents } from "../src/lib/ink/goodnotes/events";
import * as pb from "../src/lib/ink/goodnotes/protobuf";
import { allSheetCells } from "../src/lib/enrollment/charset";

async function main() {
  const langs = ["en", "hu"] as const;
  console.log("meta", sheetMeta([...langs]));
  const bytes = await buildCalibrationGoodnotes([...langs]);
  mkdirSync("tmp", { recursive: true });
  writeFileSync("tmp/InkConvert-sheet-en-hu.goodnotes", bytes);
  console.log("bytes", bytes.byteLength);

  const gn = readGoodnotes(bytes);
  console.log(
    "pages",
    gn.pages.length,
    "strokes per page",
    gn.pages.map((p) => p.strokes.filter((s) => !s.deleted).length),
  );

  const zip = readZip(bytes);
  const events = parseEvents(entryData(zip.entries.find((e) => e.name === "index.events.pb")!));
  for (const p of events.filter((e) => e.type === 2)) {
    console.log("paper", pb.getString(p.body, 9), "has18", p.body.some((f) => f.n === 18));
  }

  const cells = allSheetCells([...langs]);
  const aSlots = cells.filter((c) => c.char === "a");
  const ue = cells.filter((c) => c.char === "ü");
  console.log(
    "cells",
    cells.length,
    "a samples",
    aSlots.length,
    "ü samples",
    ue.length,
    "sentences",
    cells.filter((c) => c.kind === "sentence").length,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
