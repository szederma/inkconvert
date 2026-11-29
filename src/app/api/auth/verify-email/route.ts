import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { assertInkConvertSupabase, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/config";
import { lanSafeCookieOptions } from "@/lib/supabase/cookies";

const OTP_LEN = 8;

export async function POST(request: Request) {
  try {
    assertInkConvertSupabase();
    const body = await request.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    const token = String(body.token ?? "").replace(/\D/g, "");

    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Enter the email you signed up with." }, { status: 400 });
    }
    if (token.length !== OTP_LEN) {
      return NextResponse.json({ error: `Enter the ${OTP_LEN}-digit code from your email.` }, { status: 400 });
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

    // Confirmation emails use type "signup"; some projects deliver them as "email".
    let { data, error } = await supabase.auth.verifyOtp({ email, token, type: "signup" });
    if (error) {
      ({ data, error } = await supabase.auth.verifyOtp({ email, token, type: "email" }));
    }

    if (error || !data.session) {
      let message = error?.message ?? "That code didn’t work.";
      if (/expired|invalid|otp/i.test(message)) {
        message = "That code is invalid or expired. Request a new one and try again.";
      }
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const response = NextResponse.json({ ok: true });
    for (const c of pendingCookies) {
      response.cookies.set(c.name, c.value, c.options);
    }
    return response;
  } catch {
    return NextResponse.json({ error: "Couldn’t verify that code. Please try again." }, { status: 500 });
  }
}
