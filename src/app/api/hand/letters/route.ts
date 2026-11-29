import { createClient } from "@/lib/supabase/server";
import { refreshHandCoverage } from "@/lib/enrollment/handCoverage";

/**
 * DELETE { handId, chars?: string[], all?: boolean }
 * — remove samples for the given characters, or every sample on the hand.
 */
export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return Response.json({ error: "Your session expired. Please log in again." }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const handId = String(body.handId ?? "");
    const deleteAll = body.all === true;
    const chars = Array.isArray(body.chars)
      ? [...new Set(body.chars.map((c) => String(c).normalize("NFC")).filter(Boolean))].slice(0, 400)
      : [];
    if (!handId || (!deleteAll && !chars.length)) {
      return Response.json({ error: "Select at least one letter to remove." }, { status: 400 });
    }

    const { data: hand } = await supabase
      .from("hands")
      .select("id, languages")
      .eq("id", handId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!hand) {
      return Response.json({ error: "That handwriting profile wasn’t found. Refresh and try again." }, { status: 404 });
    }

    let query = supabase
      .from("glyphs")
      .delete({ count: "exact" })
      .eq("hand_id", handId)
      .eq("user_id", user.id);
    if (!deleteAll) query = query.in("char_key", chars);

    const { error: delErr, count } = await query;
    if (delErr) {
      console.error("letters delete", delErr.message);
      return Response.json({ error: "Couldn’t remove those samples. Please try again." }, { status: 500 });
    }

    const { coverage, stats, status } = await refreshHandCoverage(supabase, handId, hand.languages);
    const { error: handErr } = await supabase
      .from("hands")
      .update({ coverage, status, updated_at: new Date().toISOString() })
      .eq("id", handId);
    if (handErr) console.error("letters hand update", handErr.message);

    return Response.json({
      ok: true,
      removed: count ?? 0,
      all: deleteAll,
      status,
      stats: { requiredHave: stats.requiredHave, requiredTotal: stats.requiredTotal },
    });
  } catch (err) {
    console.error("letters delete", err);
    return Response.json({ error: "Couldn’t remove those samples. Please try again." }, { status: 500 });
  }
}
