import { createClient } from "@/lib/supabase/server";

/** Signed-in state for `SiteHeader`: whether there is a user, and whether their handwriting is ready. */
export async function getHeaderState() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { signedIn: false, ready: false };
    const { data: hand } = await supabase
      .from("hands")
      .select("status")
      .eq("user_id", user.id)
      .eq("status", "ready")
      .limit(1)
      .maybeSingle();
    return { signedIn: true, ready: Boolean(hand) };
  } catch {
    return { signedIn: false, ready: false };
  }
}
