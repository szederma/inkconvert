import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { assertInkConvertSupabase, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/config";
import { lanSafeCookieOptions } from "@/lib/supabase/cookies";
import { LEGAL_DOCS, MIN_AGE } from "@/lib/legal/config";
import {
  INVITE_REQUIRED_MESSAGE,
  SIGNUPS_CLOSED_MESSAGE,
  SIGNUPS_ENABLED,
} from "@/lib/auth/registration";
import { inviteErrorMessage, normalizeInviteCode } from "@/lib/auth/invites";
import { createAdminClient } from "@/lib/supabase/admin";
import { inviteRpcToSignupCode, type SignupErrorCode } from "@/lib/auth/signupErrors";
import { authCallbackUrl } from "@/lib/auth/appUrl";

function fail(error: string, code: SignupErrorCode, status = 400) {
  return NextResponse.json({ error, code }, { status });
}

function looksLikeEmailTaken(message: string) {
  return /already\s+(been\s+)?registered|already\s+exists|email.*(?:taken|in\s+use)|user.*already|duplicate/i.test(
    message,
  );
}

export async function POST(request: Request) {
  try {
    if (!SIGNUPS_ENABLED) {
      return fail(SIGNUPS_CLOSED_MESSAGE, "signups_closed", 403);
    }

    assertInkConvertSupabase();
    const body = await request.json();
    const email = String(body.email ?? "").trim();
    const password = String(body.password ?? "");
    const confirmPassword = String(body.confirmPassword ?? "");
    const inviteCode = normalizeInviteCode(String(body.inviteCode ?? ""));

    if (!email || !password) {
      return fail("Email and password are required.", !email ? "email_required" : "password_required");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return fail("Enter a valid email address.", "email_invalid");
    }
    if (password.length < 8) {
      return fail("Password must be at least 8 characters.", "password_short");
    }
    if (!confirmPassword) {
      return fail("Confirm your password.", "password_mismatch");
    }
    if (password !== confirmPassword) {
      return fail("Passwords don’t match. Re-enter them carefully.", "password_mismatch");
    }
    if (!inviteCode) {
      return fail(INVITE_REQUIRED_MESSAGE, "invite_required");
    }
    if (body.acceptTerms !== true) {
      return fail(
        `Accept the Terms of Service and Privacy Policy and confirm you are at least ${MIN_AGE}.`,
        "terms_required",
      );
    }

    const admin = createAdminClient();
    const { data: peek, error: peekError } = await admin.rpc("peek_invite_code", {
      p_code: inviteCode,
    });
    if (peekError) {
      return fail("Couldn’t verify your invite code. Please try again.", "invite_check_failed", 500);
    }
    const peekResult = peek as { ok?: boolean; error?: string } | null;
    if (!peekResult?.ok) {
      const code = inviteRpcToSignupCode(peekResult?.error);
      return fail(inviteErrorMessage(peekResult?.error), code);
    }

    const cookieStore = await cookies();
    const pendingCookies: { name: string; value: string; options: Record<string, unknown> }[] = [];

    const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            const opts = lanSafeCookieOptions(options);
            try {
              cookieStore.set(name, value, opts);
            } catch {
              /* response Set-Cookie is authoritative */
            }
            pendingCookies.push({ name, value, options: opts });
          });
        },
      },
    });

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // Public HTTPS origin so the confirm link opens on any phone/computer, not only localhost.
        emailRedirectTo: authCallbackUrl("/onboarding"),
        data: {
          terms_version: LEGAL_DOCS.terms.version,
          privacy_version: LEGAL_DOCS.privacy.version,
          invite_code: inviteCode,
        },
      },
    });

    if (error) {
      const raw = error.message || "";
      if (looksLikeEmailTaken(raw)) {
        return fail(
          "An account with this email already exists. Try logging in instead.",
          "email_taken",
        );
      }
      if (/password/i.test(raw) && /least|weak|short/i.test(raw)) {
        return fail("Password is too short. Use at least 8 characters.", "password_short");
      }
      return fail(raw || "Couldn’t create your account. Please try again.", "signup_failed");
    }

    const user = data.user;
    // With email confirmations on, duplicate signups often return 200 + user with no identities.
    if (user && Array.isArray(user.identities) && user.identities.length === 0) {
      return fail(
        "An account with this email already exists. Try logging in instead.",
        "email_taken",
      );
    }

    const userId = user?.id;
    if (!userId) {
      return fail("Couldn’t create your account. Please try again.", "signup_failed", 500);
    }

    const { data: redeemed, error: redeemError } = await admin.rpc("redeem_invite_code", {
      p_code: inviteCode,
      p_user_id: userId,
      p_email: email,
    });

    const redeemResult = redeemed as { ok?: boolean; error?: string; already?: boolean } | null;
    if (redeemError || !redeemResult?.ok) {
      try {
        await admin.auth.admin.deleteUser(userId);
      } catch {
        /* best effort */
      }
      const code = inviteRpcToSignupCode(redeemResult?.error);
      return fail(inviteErrorMessage(redeemResult?.error), code);
    }

    const hasSession = Boolean(data.session);
    const response = NextResponse.json({
      ok: true,
      session: hasSession,
      needsEmailConfirm: !hasSession,
      userId,
    });

    for (const c of pendingCookies) {
      response.cookies.set(c.name, c.value, c.options);
    }

    return response;
  } catch {
    return fail("Couldn’t create your account. Please try again in a moment.", "signup_failed", 500);
  }
}
