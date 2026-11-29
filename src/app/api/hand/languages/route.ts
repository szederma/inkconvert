import { createClient } from "@/lib/supabase/server";
import { coverageStats, normalizeLanguageIds } from "@/lib/enrollment/languages";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Your session expired. Please log in again." }, { status: 401 });
  }

  const body = await request.json();
  const handId = String(body.handId ?? "");
  const languages = normalizeLanguageIds(body.languages);
  if (!handId) return Response.json({ error: "handId required" }, { status: 400 });

  const { data: hand } = await supabase
    .from("hands")
    .select("id, coverage")
    .eq("id", handId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!hand) return Response.json({ error: "Hand not found" }, { status: 404 });

  const coverage = (hand.coverage as Record<string, number>) ?? {};
  const stats = coverageStats(coverage, languages);
  const status = stats.ready ? "ready" : "incomplete";

  const { error } = await supabase
    .from("hands")
    .update({
      languages,
      status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", handId);

  if (error) {
    return Response.json({ error: "Couldn’t save languages. Please try again." }, { status: 500 });
  }
  return Response.json({ ok: true, languages, status, stats });
}
