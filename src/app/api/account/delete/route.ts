import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseSecret } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

async function emptyStorageFolder(
  admin: ReturnType<typeof createAdminClient>,
  bucket: string,
  prefix: string,
) {
  const { data: entries, error } = await admin.storage.from(bucket).list(prefix, {
    limit: 1000,
  });
  if (error || !entries?.length) return;

  const files = entries
    .filter((e) => e.name && !e.name.endsWith("/"))
    .map((e) => `${prefix}/${e.name}`);
  if (files.length) {
    await admin.storage.from(bucket).remove(files);
  }

  // One level of nested folders (generation/upload paths are usually flat under user id).
  for (const entry of entries) {
    if (!entry.id && entry.name) {
      const nested = `${prefix}/${entry.name}`;
      const { data: children } = await admin.storage.from(bucket).list(nested, { limit: 1000 });
      if (children?.length) {
        const nestedFiles = children
          .filter((c) => c.name)
          .map((c) => `${nested}/${c.name}`);
        if (nestedFiles.length) await admin.storage.from(bucket).remove(nestedFiles);
      }
    }
  }
}

export async function POST(request: Request) {
  try {
    if (!hasSupabaseSecret()) {
      return NextResponse.json(
        { error: "Account deletion isn’t configured on this server yet." },
        { status: 503 },
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.email) {
      return NextResponse.json({ error: "Please log in to delete your account." }, { status: 401 });
    }

    let body: { password?: string; confirm?: string };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const password = String(body.password ?? "");
    const confirm = String(body.confirm ?? "").trim().toUpperCase();
    if (!password) {
      return NextResponse.json({ error: "Enter your password to confirm deletion." }, { status: 400 });
    }
    if (confirm !== "DELETE") {
      return NextResponse.json(
        { error: "Type DELETE to confirm you want to permanently erase this account." },
        { status: 400 },
      );
    }

    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password,
    });
    if (verifyError) {
      return NextResponse.json({ error: "Password is incorrect." }, { status: 403 });
    }

    const admin = createAdminClient();
    const userId = user.id;

    try {
      await emptyStorageFolder(admin, "calibrations", userId);
      await emptyStorageFolder(admin, "outputs", userId);
    } catch {
      // Continue — auth user delete still cascades DB rows.
    }

    // Explicit app data wipe (cascade also covers these when auth.users is removed).
    await admin.from("glyphs").delete().eq("user_id", userId);
    await admin.from("calibration_uploads").delete().eq("user_id", userId);
    await admin.from("generations").delete().eq("user_id", userId);
    await admin.from("hands").delete().eq("user_id", userId);
    await admin.from("profiles").delete().eq("id", userId);

    const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
    if (deleteError) {
      return NextResponse.json(
        { error: "Couldn’t delete the account. Please try again or contact support." },
        { status: 500 },
      );
    }

    try {
      await supabase.auth.signOut();
    } catch {
      /* user already removed */
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Couldn’t delete your account. Please try again." },
      { status: 500 },
    );
  }
}
