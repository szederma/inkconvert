import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { assertInkConvertSupabase, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/config";
import { lanSafeCookieOptions } from "@/lib/supabase/cookies";

export async function POST(request: Request) {
  try {
    assertInkConvertSupabase();

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      return NextResponse.json(
        { error: "Sign-in isn’t configured on this server yet. Ask the host to check environment keys." },
        { status: 500 },
      );
    }

    let body: { email?: string; password?: string };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid login request." }, { status: 400 });
    }

    const email = String(body.email ?? "").trim();
    const password = String(body.password ?? "");

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const cookieStore = await cookies();
    const pendingCookies: {
      name: string;
      value: string;
      options: Record<string, unknown>;
    }[] = [];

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
              // Route handlers should prefer Set-Cookie on the response.
            }
            pendingCookies.push({ name, value, options: opts });
          });
        },
      },
    });

    let data: Awaited<ReturnType<typeof supabase.auth.signInWithPassword>>["data"];
    let error: Awaited<ReturnType<typeof supabase.auth.signInWithPassword>>["error"];
    try {
      ({ data, error } = await supabase.auth.signInWithPassword({ email, password }));
    } catch {
      return NextResponse.json(
        { error: "Couldn’t reach the login service. Check your connection and try again." },
        { status: 503 },
      );
    }

    if (error) {
      let message = error.message;
      if (/invalid login credentials/i.test(message)) {
        message = "Wrong email or password.";
      } else if (/email not confirmed/i.test(message)) {
        message = "Confirm your email first. Open the link we sent, or enter the code on the confirm page.";
      } else if (/rate limit|too many/i.test(message)) {
        message = "Too many attempts. Wait a moment and try again.";
      } else if (/fetch failed|network|enotfound|econnrefused|timed? ?out/i.test(message)) {
        message = "Couldn’t reach the login service. Check your connection and try again.";
      }
      return NextResponse.json({ error: message }, { status: 401 });
    }

    if (!data.session) {
      return NextResponse.json(
        { error: "Signed in but no session was created. Try again." },
        { status: 500 },
      );
    }

    if (!pendingCookies.length) {
      return NextResponse.json(
        { error: "Couldn’t save your session cookie. Try again, or use the same Wi‑Fi address as the computer." },
        { status: 500 },
      );
    }

    const success = NextResponse.json({ ok: true });
    for (const c of pendingCookies) {
      success.cookies.set(c.name, c.value, c.options);
    }
    return success;
  } catch {
    return NextResponse.json(
      { error: "Couldn’t complete login. Please try again in a moment." },
      { status: 500 },
    );
  }
}
