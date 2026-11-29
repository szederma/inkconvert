import { createClient } from "@/lib/supabase/server";
import { renderPreviewSvg } from "@/lib/ink/layout/previewSvg";
import { loadHandForJob, paperGeometry, parseInkJobBody, runInkLayout } from "@/lib/ink/job";

/** Cap SVGs in one response so flips stay instant without huge payloads. */
const MAX_PREVIEW_SVGS = 16;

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

    const { text, handId, paperId, pen, seed, segmentSeeds, pageIndex } = parseInkJobBody(body);
    if (!handId) {
      return Response.json({ error: "Choose a handwriting profile first." }, { status: 400 });
    }

    const loaded = await loadHandForJob(supabase, user.id, handId);
    if (!loaded.ok) {
      return Response.json({ error: loaded.error }, { status: loaded.status });
    }

    // One layout for the whole document — page flips must not re-layout.
    const result = runInkLayout(text, loaded.glyphs, pen, paperId, seed, loaded.metrics, segmentSeeds);
    const paper = paperGeometry(paperId);
    const total = result.doc.pages.length;
    const safePage = Math.min(Math.max(0, pageIndex), Math.max(0, total - 1));

    // Window of pages around the requested index (covers Prev/Next instantly).
    let from = 0;
    if (total > MAX_PREVIEW_SVGS) {
      from = Math.max(0, Math.min(safePage - 2, total - MAX_PREVIEW_SVGS));
    }
    const to = Math.min(total, from + MAX_PREVIEW_SVGS);

    const svgs: string[] = [];
    for (let i = from; i < to; i++) {
      svgs.push(renderPreviewSvg(result.doc, i, paper));
    }

    return Response.json({
      svg: svgs[safePage - from] ?? svgs[0] ?? "",
      svgs,
      svgFrom: from,
      pages: result.stats.pages,
      missing: result.missing,
      stats: result.stats,
      pen: {
        toolId: pen.toolId,
        bodyWidthMm: pen.bodyWidthMm,
        headingWidthMm: pen.headingWidthMm,
        spacingFeel: pen.spacingFeel,
      },
    });
  } catch (err) {
    console.error("preview", err);
    return Response.json(
      { error: "Couldn’t update the preview. Please try again." },
      { status: 500 },
    );
  }
}
