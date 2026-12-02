import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { assertInkConvertSupabase, hasSupabaseSecret } from "@/lib/supabase/config";

async function adminUserConfirmed(email: string, userId?: string): Promise<boolean | null> {
  if (!hasSupabaseSecret()) return null;
  try {
    const admin = createAdminClient();

    if (userId) {
      const { data, error } = await admin.auth.admin.getUserById(userId);
      if (!error && data.user) {
        if (data.user.email?.toLowerCase() !== email) return false;
        return Boolean(data.user.email_confirmed_at);
      }
    }

    // Exact email lookup via Admin API (works even if the user confirmed on another device).
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (error) return null;
    const user = data.users.find((u) => u.email?.toLowerCase() === email);
    if (!user) return false;
    return Boolean(user.email_confirmed_at);
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  try {
    assertInkConvertSupabase();
    const url = new URL(request.url);
    const email = url.searchParams.get("email")?.trim().toLowerCase() || "";
    const userId = url.searchParams.get("userId")?.trim() || "";
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Email is required." }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user?.email?.toLowerCase() === email) {
      return NextResponse.json({
        email,
        confirmed: true,
        authenticated: true,
      });
    }

    const confirmed = await adminUserConfirmed(email, userId || undefined);
    return NextResponse.json({
      email,
      confirmed: confirmed === true,
      authenticated: false,
      pending: confirmed === null ? true : !confirmed,
    });
  } catch {
    return NextResponse.json({ error: "Couldn’t check confirmation status." }, { status: 500 });
  }
}
