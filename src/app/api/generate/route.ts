import { createHash } from "crypto";
import { readFile } from "fs/promises";
import path from "path";
import { createClient } from "@/lib/supabase/server";
import { writeGoodnotes } from "@/lib/ink/goodnotes";
import { PAPERS } from "@/lib/ink/types";
import { loadHandForJob, paperGeometry, parseInkJobBody, runInkLayout } from "@/lib/ink/job";
import { paperPdfFromTemplate, writeInkPdf } from "@/lib/ink/pdf/exportPdf";

/** First non-empty line (without heading marker) as the PDF title. */
function pdfTitle(text: string): string {
  const line = text
    .split("\n")
    .map((l) => l.replace(/^#+\s*/, "").trim())
    .find(Boolean);
  return line ? line.slice(0, 80) : "InkConvert notes";
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return Response.json({ error: "Your session expired. Please log in again." }, { status: 401 });
    }

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid request. Please try again." }, { status: 400 });
    }

    const { text, handId, paperId, pen, seed, segmentSeeds } = parseInkJobBody(body);

    if (!text.trim()) {
      return Response.json({ error: "Enter some text before generating." }, { status: 400 });
    }
    if (!handId) {
      return Response.json({ error: "Choose a handwriting profile first." }, { status: 400 });
    }

    const loaded = await loadHandForJob(supabase, user.id, handId);
    if (!loaded.ok) {
      return Response.json({ error: loaded.error }, { status: loaded.status });
    }

    const result = runInkLayout(text, loaded.glyphs, pen, paperId, seed, loaded.metrics, segmentSeeds);

    const paper = PAPERS[paperId];
    const templatePath = path.join(process.cwd(), "public", "templates", "paper", `${paper.file}.goodnotes`);
    let template: Buffer;
    try {
      template = await readFile(templatePath);
    } catch {
      return Response.json(
        { error: "Paper template is missing on the server. Please try again later." },
        { status: 500 },
      );
    }
    const asPdf = body.format === "pdf";
    const bytes = asPdf
      ? await writeInkPdf(result.doc, paperGeometry(paperId), {
          paperPdf: paperPdfFromTemplate(template),
          title: pdfTitle(text),
        })
      : await writeGoodnotes(template, result.doc);
    const ext = asPdf ? "pdf" : "goodnotes";
    const contentType = asPdf ? "application/pdf" : "application/octet-stream";

    const hash = createHash("sha256").update(text).digest("hex").slice(0, 16);
    const outPath = `${user.id}/${Date.now()}-${hash}.${ext}`;
    const { error: upErr } = await supabase.storage.from("outputs").upload(outPath, bytes, {
      contentType,
      upsert: false,
    });
    if (upErr) {
      console.error("generate storage", upErr);
    } else {
      await supabase.from("generations").insert({
        user_id: user.id,
        hand_id: handId,
        settings: {
          paperId,
          penTool: pen.toolId,
          penSizeMm: pen.bodyWidthMm,
          headingSizeMm: pen.headingWidthMm,
          colorId: pen.colorId,
          spacingFeel: pen.spacingFeel,
          seed,
          format: ext,
        },
        input_text: text,
        input_hash: hash,
        output_path: outPath,
      });
    }

    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="InkConvert-notes.${ext}"`,
        "X-Missing-Glyphs": encodeURIComponent(result.missing.slice(0, 40).join(",")),
        "X-Page-Count": String(result.stats.pages),
      },
    });
  } catch (err) {
    console.error("generate", err);
    return Response.json(
      { error: "Couldn’t generate your notebook. Please try again." },
      { status: 500 },
    );
  }
}
