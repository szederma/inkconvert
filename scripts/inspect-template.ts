import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { readZip, entryData } from "../src/lib/ink/goodnotes/zip";
import { parseEvents, type EventRecord } from "../src/lib/ink/goodnotes/events";
import * as pb from "../src/lib/ink/goodnotes/protobuf";
import { tryUtf8 } from "../src/lib/ink/goodnotes/bytes";

function dumpMessage(label: string, body: pb.Message, depth = 0) {
  const pad = "  ".repeat(depth);
  console.log(`${pad}${label}`);
  for (const f of body) {
    if (f.wt === 0) {
      console.log(`${pad}  var ${f.n} = ${f.v}`);
      continue;
    }
    if (f.wt === 1 || f.wt === 5) {
      console.log(`${pad}  fixed ${f.n} len=${f.v.length}`);
      continue;
    }
    const s = tryUtf8(f.v);
    // eslint-disable-next-line no-control-regex
    if (s && !/[\u0000-\u001f\u007f]/.test(s) && s.length < 200) {
      console.log(`${pad}  str ${f.n} = ${s}`);
      continue;
    }
    try {
      const sub = pb.parse(f.v);
      dumpMessage(`msg ${f.n}`, sub, depth + 1);
    } catch {
      console.log(`${pad}  bytes ${f.n} len=${f.v.length} head=${Buffer.from(f.v.slice(0, 12)).toString("hex")}`);
    }
  }
}

const zip = readZip(new Uint8Array(readFileSync("public/templates/paper/a4-ruled-yellow.goodnotes")));
for (const e of zip.entries) console.log(e.name, entryData(e).length);

const events = parseEvents(entryData(zip.entries.find((e) => e.name === "index.events.pb")!));
const byType = (t: number) => events.filter((r: EventRecord) => r.type === t);
console.log("types", [...new Set(events.map((e) => e.type))].sort((a, b) => a - b).join(","));

for (const p of byType(2)) dumpMessage("PAPER " + p.id, p.body);
for (const a of byType(6)) dumpMessage("ATTACHMENT " + a.id, a.body);
dumpMessage("INDEX.ATTACHMENTS", pb.parse(entryData(zip.entries.find((e) => e.name === "index.attachments.pb")!)));

mkdirSync("tmp", { recursive: true });
for (const e of zip.entries.filter((e) => e.name.startsWith("attachments/"))) {
  const data = entryData(e);
  writeFileSync(`tmp/${e.name.replace(/\//g, "_")}`, data);
  console.log("saved", e.name, data.length, Buffer.from(data.slice(0, 8)).toString("latin1"));
}
