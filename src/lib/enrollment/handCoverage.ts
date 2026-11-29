import type { SupabaseClient } from "@supabase/supabase-js";
import { coverageStats, normalizeLanguageIds, type LanguageId } from "./languages";

/** Recount saved single-letter samples and update the hand's coverage + ready status. */
export async function refreshHandCoverage(
  supabase: SupabaseClient,
  handId: string,
  langsInput: LanguageId[] | unknown,
) {
  const langs = normalizeLanguageIds(langsInput);
  const { data: rows, error } = await supabase.from("glyphs").select("char_key").eq("hand_id", handId);
  if (error) throw new Error(error.message);

  const coverage: Record<string, number> = {};
  for (const g of rows ?? []) {
    const k = String(g.char_key).normalize("NFC");
    if (k === " " || [...k].length > 1) continue; // pairs/space don't count as letter coverage
    coverage[k] = (coverage[k] ?? 0) + 1;
  }
  const stats = coverageStats(coverage, langs);
  const status = stats.ready ? "ready" : "incomplete";
  return { coverage, stats, status: status as "ready" | "incomplete", langs };
}
