import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { assertInkConvertSupabase, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/config";
import { lanSafeCookieOptions } from "@/lib/supabase/cookies";
import { LEGAL_DOCS, MIN_AGE } from "@/lib/legal/config";
import { SIGNUPS_CLOSED_MESSAGE, SIGNUPS_ENABLED } from "@/lib/auth/registration";

export async function POST(request: Request) {
  try {
    if (!SIGNUPS_ENABLED) {
      return NextResponse.json({ error: SIGNUPS_CLOSED_MESSAGE }, { status: 403 });
    }

    assertInkConvertSupabase();
    const body = await request.json();
    const email = String(body.email ?? "").trim();
    const password = String(body.password ?? "");
    const origin = String(body.origin ?? new URL(request.url).origin);

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
    }
    if (body.acceptTerms !== true) {
      return NextResponse.json(
        { error: `Accept the Terms of Service and Privacy Policy and confirm you are at least ${MIN_AGE}.` },
        { status: 400 },
      );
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
        emailRedirectTo: `${origin}/auth/callback`,
        data: {
          terms_version: LEGAL_DOCS.terms.version,
          privacy_version: LEGAL_DOCS.privacy.version,
        },
      },
    });

    if (error) {
      let message = error.message;
      if (/already (been )?registered|already exists/i.test(message)) {
        message = "An account with this email already exists. Try logging in instead.";
      } else if (/password/i.test(message) && /least|weak|short/i.test(message)) {
        message = "Password is too short. Use at least 8 characters.";
      }
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const hasSession = Boolean(data.session);
    const response = NextResponse.json({
      ok: true,
      session: hasSession,
      needsEmailConfirm: !hasSession,
    });

    for (const c of pendingCookies) {
      response.cookies.set(c.name, c.value, c.options);
    }

    return response;
  } catch {
    return NextResponse.json(
      { error: "Couldn’t create your account. Please try again in a moment." },
      { status: 500 },
    );
  }
}
