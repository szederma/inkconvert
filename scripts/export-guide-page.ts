import { writeFileSync, mkdirSync } from "fs";
import { buildSheetPagePdfs } from "../src/lib/enrollment/sheetPdf";

async function main() {
  const pdfs = await buildSheetPagePdfs(["en", "hu"]);
  mkdirSync("tmp", { recursive: true });
  writeFileSync("tmp/sheet-page0-guide.pdf", pdfs[0]!);
  console.log("guide bytes", pdfs[0]!.byteLength, "total pages", pdfs.length);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
