import { createClient } from "@/lib/supabase/server";
import { coverageStats, normalizeLanguageIds, type LanguageId } from "@/lib/enrollment/languages";

export type HandRow = {
  id: string;
  name: string;
  status: string;
  coverage: Record<string, number> | null;
  languages: string[] | null;
};

export async function getUserHands() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { user: null, hands: [] as HandRow[], readyHands: [] as HandRow[] };

  const { data } = await supabase
    .from("hands")
    .select("id, name, status, coverage, languages")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  const hands = (data ?? []).map((h) => ({
    ...h,
    coverage: (h.coverage as Record<string, number>) ?? {},
    languages: (h.languages as string[] | null) ?? ["en"],
  })) as HandRow[];

  const readyHands = hands.filter((h) => {
    const langs = normalizeLanguageIds(h.languages) as LanguageId[];
    if (h.status === "ready") return true;
    return coverageStats(h.coverage, langs).ready;
  });

  return { user, hands, readyHands };
}

/** Redirect target when handwriting is not ready. */
export function onboardingPath(handId?: string) {
  return handId ? `/onboarding?hand=${handId}` : "/onboarding";
}
