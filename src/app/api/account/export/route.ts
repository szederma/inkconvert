import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Everything stored about the signed-in user, as one JSON file (GDPR access and portability). */
export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Please log in to continue." }, { status: 401 });
    }

    const own = <T extends string>(table: T, column = "user_id") =>
      supabase.from(table).select("*").eq(column, user.id);

    const [profile, hands, glyphs, uploads, generations, acceptances] = await Promise.all([
      own("profiles", "id").maybeSingle(),
      own("hands"),
      own("glyphs").order("char_key"),
      own("calibration_uploads").order("created_at"),
      own("generations").order("created_at"),
      own("legal_acceptances").order("accepted_at"),
    ]);
    const failed = [profile, hands, glyphs, uploads, generations, acceptances].find((r) => r.error);
    if (failed) {
      return NextResponse.json({ error: "Couldn’t collect your data. Please try again." }, { status: 500 });
    }

    const exportData = {
      exported_at: new Date().toISOString(),
      about:
        "All personal data InkConvert stores for your account. Uploaded sheets and generated files are listed by storage path; download generated pages from the Library.",
      account: {
        id: user.id,
        email: user.email,
        created_at: user.created_at,
        last_sign_in_at: user.last_sign_in_at,
        email_confirmed_at: user.email_confirmed_at,
      },
      profile: profile.data,
      handwriting: hands.data,
      letter_samples: glyphs.data,
      sheet_uploads: uploads.data,
      pages: generations.data,
      legal_acceptances: acceptances.data,
    };

    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(exportData, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="inkconvert-data-${date}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Couldn’t collect your data. Please try again." }, { status: 500 });
  }
}
