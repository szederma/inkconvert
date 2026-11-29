import { buildCalibrationGoodnotes, sheetMeta } from "@/lib/enrollment/buildSheet";
import { normalizeLanguageIds } from "@/lib/enrollment/languages";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const langs = normalizeLanguageIds(
      url.searchParams.get("langs") ?? url.searchParams.get("lang") ?? "en",
    );
    const bytes = await buildCalibrationGoodnotes(langs);
    const meta = sheetMeta(langs);
    const name = `InkConvert-sheet-${langs.join("-")}.goodnotes`;
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
        "X-InkConvert-Pages": String(meta.pages),
        "X-InkConvert-Chars": String(meta.charCount),
        "X-InkConvert-Languages": langs.join(","),
      },
    });
  } catch (err) {
    console.error("sheet", err);
    return Response.json(
      { error: "Couldn’t download the character sheet. Please try again." },
      { status: 500 },
    );
  }
}
