import { createClient } from "@supabase/supabase-js";
import {
  assertInkConvertSupabase,
  hasSupabaseSecret,
  SUPABASE_SECRET_KEY,
  SUPABASE_URL,
} from "./config";

/** Privileged server client (bypasses RLS). Only for account deletion and admin tasks. */
export function createAdminClient() {
  assertInkConvertSupabase();
  if (!hasSupabaseSecret()) {
    throw new Error("Server secret key is not configured.");
  }
  return createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
