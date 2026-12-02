import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isAuthEntryPath, isPublicApiPath, isPublicPath, safeNextPath } from "@/lib/auth/paths";
import {
  assertInkConvertSupabase,
  hasSupabaseConfig,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
} from "./config";
import { lanSafeCookieOptions } from "./cookies";
import { allowedWithoutAcceptance, missingAcceptances } from "@/lib/legal/acceptance";

async function appHomeForUser(
  supabase: ReturnType<typeof createServerClient>,
  userId: string,
) {
  const { data: hands } = await supabase
    .from("hands")
    .select("status")
    .eq("user_id", userId)
    .eq("status", "ready")
    .limit(1);
  return hands?.length ? "/create" : "/onboarding";
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  if (!hasSupabaseConfig()) {
    return supabaseResponse;
  }
  assertInkConvertSupabase();

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, lanSafeCookieOptions(options)),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isApi = path.startsWith("/api/");
  const publicPage = isPublicPath(path);
  const publicApi = isPublicApiPath(path);
  const needsHandwriting =
    path.startsWith("/create") ||
    path.startsWith("/preferences") ||
    path.startsWith("/library") ||
    path === "/api/generate" ||
    path === "/api/preview";
  // Admin tools stay available even before handwriting setup is finished.
  const isAdminArea = path.startsWith("/admin") || path.startsWith("/api/admin");

  // Guests may only use marketing/auth pages and a few public APIs.
  if (!user && !publicPage && !(isApi && publicApi)) {
    if (isApi) {
      return NextResponse.json({ error: "Please log in to continue." }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", safeNextPath(path, "/onboarding"));
    return NextResponse.redirect(url);
  }

  // Signed-in users leave auth entry pages for the app (landing "/" stays available).
  if (user && isAuthEntryPath(path)) {
    const url = request.nextUrl.clone();
    const next = safeNextPath(request.nextUrl.searchParams.get("next"), "");
    url.pathname = next || (await appHomeForUser(supabase, user.id));
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Current Terms and Privacy Policy must be accepted before using the app.
  if (user && !isApi && !publicPage && !allowedWithoutAcceptance(path)) {
    const missing = await missingAcceptances(supabase, user.id);
    if (missing.length) {
      const url = request.nextUrl.clone();
      url.pathname = "/accept-terms";
      url.search = "";
      url.searchParams.set("next", safeNextPath(path + request.nextUrl.search, "/onboarding"));
      return NextResponse.redirect(url);
    }
  }

  if (user && needsHandwriting && !isApi && !isAdminArea) {
    const { data: hands } = await supabase
      .from("hands")
      .select("status")
      .eq("user_id", user.id)
      .eq("status", "ready")
      .limit(1);
    if (!hands?.length) {
      const url = request.nextUrl.clone();
      url.pathname = "/onboarding";
      url.searchParams.set("required", "1");
      return NextResponse.redirect(url);
    }
  }

  return supabaseResponse;
}
