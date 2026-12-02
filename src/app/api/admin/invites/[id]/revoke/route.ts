import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { error } = await requireAdminApi();
  if (error) return error;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing invite id." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error: qErr } = await admin
    .from("invite_codes")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .is("revoked_at", null)
    .select("id, code, label, max_uses, uses_count, expires_at, revoked_at, created_at, last_used_at")
    .maybeSingle();

  if (qErr) {
    return NextResponse.json({ error: "Couldn’t revoke that invite." }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "Invite not found or already revoked." }, { status: 404 });
  }

  return NextResponse.json({ invite: data });
}
