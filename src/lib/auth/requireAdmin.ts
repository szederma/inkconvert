import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/auth/admin";

export async function requireAdminUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { user: null as null, denied: "auth" as const, supabase };
  if (!isAdminEmail(user.email)) return { user: null as null, denied: "forbidden" as const, supabase };
  return { user, denied: null as null, supabase };
}

/** Server Component / page gate — non-admins never see the route. */
export async function requireAdminPage(nextPath = "/admin/invites") {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  if (!isAdminEmail(user.email)) redirect("/create");
  return user;
}

/** API gate — 401 / 403 JSON. */
export async function requireAdminApi() {
  const result = await requireAdminUser();
  if (result.denied === "auth") {
    return {
      user: null as null,
      error: NextResponse.json({ error: "Please log in to continue." }, { status: 401 }),
    };
  }
  if (result.denied === "forbidden") {
    return {
      user: null as null,
      error: NextResponse.json({ error: "You don’t have access to this." }, { status: 403 }),
    };
  }
  return { user: result.user, error: null as null };
}
