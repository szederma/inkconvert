/**
 * Extract thumbnail.jpg from each public/templates/paper/*.goodnotes
 * into public/templates/paper/previews/<file>.jpg for live preview backgrounds.
 */
import { unzipSync } from "fflate";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";

const root = path.join(process.cwd(), "public", "templates", "paper");
const outDir = path.join(root, "previews");
mkdirSync(outDir, { recursive: true });

for (const name of readdirSync(root)) {
  if (!name.endsWith(".goodnotes")) continue;
  const base = name.replace(/\.goodnotes$/i, "");
  const buf = readFileSync(path.join(root, name));
  const files = unzipSync(new Uint8Array(buf));
  const thumb = files["thumbnail.jpg"];
  if (!thumb) {
    console.warn("skip (no thumbnail):", name);
    continue;
  }
  const dest = path.join(outDir, `${base}.jpg`);
  writeFileSync(dest, thumb);
  console.log("wrote", path.relative(process.cwd(), dest), thumb.length);
}
