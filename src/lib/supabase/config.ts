export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
/** Server-only secret / legacy service_role key — never expose to the browser. */
export const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

export const EXPECTED_SUPABASE_URL = "https://reccrgwhbyihmqgaslnz.supabase.co";

export function assertInkConvertSupabase() {
  if (SUPABASE_URL && SUPABASE_URL !== EXPECTED_SUPABASE_URL) {
    throw new Error(
      `InkConvert must use ${EXPECTED_SUPABASE_URL} only (got ${SUPABASE_URL})`,
    );
  }
}

export function hasSupabaseConfig() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function hasSupabaseSecret() {
  return Boolean(SUPABASE_URL && SUPABASE_SECRET_KEY);
}
