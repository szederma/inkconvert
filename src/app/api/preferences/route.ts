import { createClient } from "@/lib/supabase/server";
import { parsePreferences, type CreatePreferences } from "@/lib/ink/preferences";

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return Response.json({ error: "Your session expired. Please log in again." }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("profiles")
      .select("preferences")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      console.error("preferences get", error.message);
      return Response.json({ preferences: parsePreferences({}) });
    }

    return Response.json({ preferences: parsePreferences(data?.preferences) });
  } catch (e) {
    console.error("preferences get", e);
    return Response.json({ preferences: parsePreferences({}) });
  }
}

export async function PUT(request: Request) {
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
      return Response.json({ error: "Invalid preferences payload." }, { status: 400 });
    }

    const preferences: CreatePreferences = parsePreferences(body.preferences ?? body);

    const { error } = await supabase.from("profiles").upsert(
      {
        id: user.id,
        preferences,
      },
      { onConflict: "id" },
    );

    if (error) {
      // Column may be missing before migration — don't break Create.
      console.error("preferences put", error.message);
      if (/preferences|column/i.test(error.message)) {
        return Response.json(
          {
            error: "Preferences storage isn’t ready yet. Try again after a moment.",
            preferences,
          },
          { status: 503 },
        );
      }
      return Response.json({ error: "Couldn’t save preferences." }, { status: 500 });
    }

    return Response.json({ ok: true, preferences });
  } catch (e) {
    console.error("preferences put", e);
    return Response.json({ error: "Couldn’t save preferences." }, { status: 500 });
  }
}
