import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateInviteCode, normalizeInviteCode, type InviteCodeRow } from "@/lib/auth/invites";

export async function GET() {
  const { error } = await requireAdminApi();
  if (error) return error;

  const admin = createAdminClient();
  const { data, error: qErr } = await admin
    .from("invite_codes")
    .select("id, code, label, max_uses, uses_count, expires_at, revoked_at, created_at, last_used_at")
    .order("created_at", { ascending: false })
    .limit(200);

  if (qErr) {
    return NextResponse.json({ error: "Couldn’t load invite codes." }, { status: 500 });
  }

  return NextResponse.json({ invites: (data ?? []) as InviteCodeRow[] });
}

export async function POST(request: Request) {
  const gate = await requireAdminApi();
  if (gate.error) return gate.error;

  let body: {
    label?: string;
    maxUses?: number;
    expiresInDays?: number | null;
    code?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const label = String(body.label ?? "").trim().slice(0, 120) || null;
  const maxUses = Math.min(500, Math.max(1, Math.floor(Number(body.maxUses) || 1)));
  const expiresInDays =
    body.expiresInDays === null || body.expiresInDays === undefined
      ? null
      : Math.min(3650, Math.max(1, Math.floor(Number(body.expiresInDays))));

  let code = body.code ? normalizeInviteCode(body.code) : generateInviteCode();
  if (code.length < 6) {
    return NextResponse.json({ error: "Invite code is too short." }, { status: 400 });
  }

  const expiresAt =
    expiresInDays == null
      ? null
      : new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();

  const admin = createAdminClient();

  // Rare collision — regenerate once.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await admin
      .from("invite_codes")
      .insert({
        code,
        label,
        max_uses: maxUses,
        expires_at: expiresAt,
        created_by: gate.user.id,
      })
      .select("id, code, label, max_uses, uses_count, expires_at, revoked_at, created_at, last_used_at")
      .single();

    if (!error && data) {
      return NextResponse.json({ invite: data as InviteCodeRow });
    }
    if (error?.code === "23505") {
      code = generateInviteCode();
      continue;
    }
    return NextResponse.json({ error: "Couldn’t create invite code." }, { status: 500 });
  }

  return NextResponse.json({ error: "Couldn’t create a unique invite code." }, { status: 500 });
}
