import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { assertInkConvertSupabase, SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";
import { lanSafeCookieOptions } from "./cookies";

export async function createClient() {
  assertInkConvertSupabase();
  const cookieStore = await cookies();

  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, lanSafeCookieOptions(options));
          });
        } catch {
          /* called from a Server Component — ignore */
        }
      },
    },
  });
}
