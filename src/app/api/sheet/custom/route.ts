import { createClient } from "@/lib/supabase/server";
import { buildCustomSheetGoodnotes } from "@/lib/enrollment/buildSheet";
import {
  buildCustomSlots,
  CUSTOM_SHEET_MAX_CHARS,
  SHEET_LAYOUT_VERSION,
} from "@/lib/enrollment/sheetPlan";

/** POST { chars: string[], copies?: number, replace?: boolean } → `.goodnotes` with only those letters. */
export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return Response.json({ error: "Your session expired. Please log in again." }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const raw = Array.isArray(body.chars) ? body.chars.map(String) : [];
    const copies = Math.max(1, Math.min(5, Math.floor(Number(body.copies) || 3)));
    const replace = body.replace === true;

    if (raw.length > CUSTOM_SHEET_MAX_CHARS) {
      return Response.json(
        { error: `Pick at most ${CUSTOM_SHEET_MAX_CHARS} letters per sheet.` },
        { status: 400 },
      );
    }
    // Same filtering/order the sheet itself uses, so the spec matches the drawn boxes.
    const slots = buildCustomSlots(raw, copies);
    const chars = [...new Set(slots.map((s) => s.char))];
    if (!chars.length) {
      return Response.json({ error: "Select at least one letter first." }, { status: 400 });
    }

    const bytes = await buildCustomSheetGoodnotes({
      v: 1,
      chars,
      copies,
      replace,
      layout: SHEET_LAYOUT_VERSION,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="InkConvert-letters-${stamp}.goodnotes"`,
        "Cache-Control": "no-store",
        "X-InkConvert-Chars": String(chars.length),
      },
    });
  } catch (err) {
    console.error("custom sheet", err);
    return Response.json({ error: "Couldn’t build that sheet. Please try again." }, { status: 500 });
  }
}
