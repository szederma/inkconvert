import { readFileSync, writeFileSync } from "fs";
import { makeSyntheticGlyphs } from "../src/lib/ink/layout/syntheticGlyphs";
import { layoutText } from "../src/lib/ink/layout/layout";
import { writeGoodnotes } from "../src/lib/ink/goodnotes";

async function main() {
  const g = makeSyntheticGlyphs();
  const r = layoutText("Hello InkConvert\n# Heading\nSecond line.", g, { seed: 1 });
  const tpl = readFileSync("public/templates/paper/a4-ruled-yellow.goodnotes");
  const out = await writeGoodnotes(tpl, r.doc);
  writeFileSync("public/templates/sheets/demo-out.goodnotes", out);
  console.log("pages", r.stats.pages, "strokes", r.stats.strokes, "bytes", out.byteLength);
}

main();
