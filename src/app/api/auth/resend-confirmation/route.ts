import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { assertInkConvertSupabase, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/config";
import { authCallbackUrl } from "@/lib/auth/appUrl";

export async function POST(request: Request) {
  try {
    assertInkConvertSupabase();
    const body = await request.json();
    const email = String(body.email ?? "").trim().toLowerCase();

    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Enter the email you signed up with." }, { status: 400 });
    }

    // Stateless client: resend does not create a session.
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: authCallbackUrl("/onboarding") },
    });

    if (error) {
      let message = error.message;
      if (/rate|too many|frequency/i.test(message)) {
        message = "Please wait a minute before requesting another email.";
      } else if (/not found|signup/i.test(message)) {
        message = "No pending signup for that email. Try creating an account again.";
      }
      return NextResponse.json({ error: message }, { status: 400 });
    }

    // Always look successful to the client (avoids email enumeration).
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Couldn’t send a new email. Please try again." }, { status: 500 });
  }
}
