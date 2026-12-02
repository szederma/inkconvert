import { createClient } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/auth/admin";

/** Signed-in state for `SiteHeader`: user, handwriting ready, and admin access. */
export async function getHeaderState() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { signedIn: false, ready: false, isAdmin: false };
    const { data: hand } = await supabase
      .from("hands")
      .select("status")
      .eq("user_id", user.id)
      .eq("status", "ready")
      .limit(1)
      .maybeSingle();
    return {
      signedIn: true,
      ready: Boolean(hand),
      isAdmin: isAdminEmail(user.email),
    };
  } catch {
    return { signedIn: false, ready: false, isAdmin: false };
  }
}
