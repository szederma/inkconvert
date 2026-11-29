import { createClient } from "@/lib/supabase/server";
import { loadHandForJob } from "@/lib/ink/job";

/** Glyphs + style metrics for on-device layout (write-on-page mode). */
export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return Response.json({ error: "Your session expired. Please log in again." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const handId = String((body as Record<string, unknown>).handId ?? "");
    if (!handId) {
      return Response.json({ error: "Choose a handwriting profile first." }, { status: 400 });
    }

    const loaded = await loadHandForJob(supabase, user.id, handId);
    if (!loaded.ok) {
      return Response.json({ error: loaded.error }, { status: loaded.status });
    }
    return Response.json({ glyphs: loaded.glyphs, metrics: loaded.metrics });
  } catch (err) {
    console.error("hand glyphs", err);
    return Response.json({ error: "Couldn’t load your handwriting. Please try again." }, { status: 500 });
  }
}
