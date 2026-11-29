import { NextResponse } from "next/server";
import { LEGAL_DOCS, LEGAL_DOC_IDS } from "@/lib/legal/config";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Please log in to continue." }, { status: 401 });
    }

    let body: { accept?: unknown; versions?: Record<string, unknown> };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }
    if (body.accept !== true) {
      return NextResponse.json({ error: "Tick the box to accept the Terms and Privacy Policy." }, { status: 400 });
    }
    // The page the user read must still be the current version.
    const stale = LEGAL_DOC_IDS.some((id) => body.versions?.[id] !== LEGAL_DOCS[id].version);
    if (stale) {
      return NextResponse.json(
        { error: "The documents were just updated. Refresh the page and review the latest version." },
        { status: 409 },
      );
    }

    const rows = LEGAL_DOC_IDS.map((id) => ({
      user_id: user.id,
      document: id,
      version: LEGAL_DOCS[id].version,
      source: "update",
    }));
    const { error } = await supabase
      .from("legal_acceptances")
      .upsert(rows, { onConflict: "user_id,document,version", ignoreDuplicates: true });
    if (error) {
      return NextResponse.json({ error: "Couldn’t save your acceptance. Please try again." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Couldn’t save your acceptance. Please try again." }, { status: 500 });
  }
}
