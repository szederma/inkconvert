import { createBrowserClient } from "@supabase/ssr";
import { assertInkConvertSupabase, SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";

export function createClient() {
  assertInkConvertSupabase();
  return createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}
