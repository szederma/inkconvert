import { writeFileSync, mkdirSync } from "fs";
import { resolve } from "path";
import { buildCalibrationGoodnotes } from "../src/lib/enrollment/buildSheet";

async function main() {
  const outDir = resolve("public/templates/sheets");
  mkdirSync(outDir, { recursive: true });
  const bytes = await buildCalibrationGoodnotes();
  const out = resolve(outDir, "InkConvert-character-sheet.goodnotes");
  writeFileSync(out, bytes);
  console.log("Wrote", out, bytes.byteLength, "bytes");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
