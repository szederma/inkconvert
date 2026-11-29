/**
 * Smoke-test pressure-pen geometry decode (the layout GoodNotes uses with Apple Pencil).
 */
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

// Load via tsx-compiled path — run with: npx tsx scripts/smoke-pressure-geometry.mjs
const { encodeGeometry, decodeGeometry, polylineToGeometry, geometryToPolyline, PRESSURE_SIG } =
  await import("../src/lib/ink/goodnotes/stroke.ts");
const { tplEncode } = await import("../src/lib/ink/goodnotes/tpl.ts");
const { lz4FrameEncode } = await import("../src/lib/ink/goodnotes/lz4.ts");

// Build a tiny pressure stroke: move (10,20,r=1.5) + one quad (30,40,1.5, 50,60,1.5)
const flags = [0, 1];
const start = [10, 20, 1.5];
const seg = [30, 40, 1.5, 50, 60, 1.5];
const rest = [[], [], [], [], [], [], []]; // remaining A(...) arrays empty
const values = [2, flags, start, seg, ...rest.map(() => [])];
// Signature has 11 top-level fields: v + 10 arrays
const sig = PRESSURE_SIG;
const frame = lz4FrameEncode(tplEncode({ sig, values: [2, flags, start, seg, [], [], [], [], [], [], []] }));

const g = decodeGeometry(frame);
console.log("decoded width", g.width.toFixed(2), "starts", g.starts, "quads", g.quads);
const pts = geometryToPolyline(g);
console.log("polyline", pts);

if (g.starts.length !== 1 || g.quads.length !== 1) {
  throw new Error("unexpected geometry shape");
}
if (Math.abs(pts[0].x - 10) > 1e-3 || Math.abs(pts[0].y - 20) > 1e-3) {
  throw new Error("start point mismatch");
}
console.log("ok pressure geometry");

// Round-trip uniform still works
const u = polylineToGeometry(
  [
    { x: 1, y: 2 },
    { x: 3, y: 4 },
    { x: 5, y: 6 },
  ],
  2,
);
const back = geometryToPolyline(decodeGeometry(encodeGeometry(u)));
console.log("uniform roundtrip pts", back.length);
console.log("ok");
