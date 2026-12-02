import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { inviteErrorMessage, normalizeInviteCode } from "@/lib/auth/invites";
import { SIGNUPS_CLOSED_MESSAGE, SIGNUPS_ENABLED } from "@/lib/auth/registration";
import { inviteRpcToSignupCode } from "@/lib/auth/signupErrors";

export async function POST(request: Request) {
  try {
    if (!SIGNUPS_ENABLED) {
      return NextResponse.json(
        { error: SIGNUPS_CLOSED_MESSAGE, code: "signups_closed" },
        { status: 403 },
      );
    }

    let body: { code?: string };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request.", code: "signup_failed" }, { status: 400 });
    }

    const code = normalizeInviteCode(String(body.code ?? ""));
    if (!code) {
      return NextResponse.json(
        { ok: false, error: "Enter your invite code.", code: "invite_required" },
        { status: 400 },
      );
    }

    const admin = createAdminClient();
    const { data, error } = await admin.rpc("peek_invite_code", { p_code: code });
    if (error) {
      return NextResponse.json(
        { error: "Couldn’t check that invite code.", code: "invite_check_failed" },
        { status: 500 },
      );
    }

    const result = data as { ok?: boolean; error?: string } | null;
    if (!result?.ok) {
      const errCode = inviteRpcToSignupCode(result?.error);
      return NextResponse.json(
        { ok: false, error: inviteErrorMessage(result?.error), code: errCode },
        { status: 400 },
      );
    }

    return NextResponse.json({ ok: true, code });
  } catch {
    return NextResponse.json(
      { error: "Couldn’t check that invite code.", code: "invite_check_failed" },
      { status: 500 },
    );
  }
}
