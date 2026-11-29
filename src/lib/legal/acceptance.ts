import type { SupabaseClient } from "@supabase/supabase-js";
import { LEGAL_DOCS, LEGAL_DOC_IDS, type LegalDocId } from "./config";

export type AcceptanceRow = { document: LegalDocId; version: string; source: string; accepted_at: string };

/** Documents whose current version the user has not accepted yet. */
export async function missingAcceptances(supabase: SupabaseClient, userId: string): Promise<LegalDocId[]> {
  const { data, error } = await supabase
    .from("legal_acceptances")
    .select("document, version")
    .eq("user_id", userId)
    .in(
      "version",
      LEGAL_DOC_IDS.map((id) => LEGAL_DOCS[id].version),
    );
  // Never lock people out of the app because the check itself failed.
  if (error) {
    console.error("legal acceptance check", error.message);
    return [];
  }
  const have = new Set((data ?? []).map((r) => `${r.document}:${r.version}`));
  return LEGAL_DOC_IDS.filter((id) => !have.has(`${id}:${LEGAL_DOCS[id].version}`));
}

/** Paths a signed-in user may open before accepting the current documents. */
export function allowedWithoutAcceptance(path: string) {
  return (
    path === "/accept-terms" ||
    path === "/account" ||
    path === "/terms" ||
    path === "/privacy" ||
    path === "/imprint" ||
    path.startsWith("/auth/")
  );
}
