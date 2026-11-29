import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PreferencesEditor } from "@/components/PreferencesEditor";
import { normalizeLanguageIds } from "@/lib/enrollment/languages";
import { parsePreferences } from "@/lib/ink/preferences";
import { parseHandMetrics } from "@/lib/enrollment/handMetrics";

export const metadata = { title: "Style · InkConvert" };

export default async function PreferencesPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const setup = (await searchParams).setup === "1";

  const [{ data: hands }, { data: profile }] = await Promise.all([
    supabase
      .from("hands")
      .select("id, name, status, languages, metrics")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true }),
    supabase.from("profiles").select("preferences").eq("id", user.id).maybeSingle(),
  ]);

  const ready = (hands ?? []).filter((h) => h.status === "ready");
  if (!ready.length) redirect("/onboarding?required=1");

  const prefs = parsePreferences(profile?.preferences);
  const preferredHand = ready.find((h) => h.id === prefs.handId) ?? ready[0]!;

  return (
    <PreferencesEditor
      hands={ready.map((h) => ({
        id: h.id,
        name: h.name,
        status: h.status,
        languages: normalizeLanguageIds(h.languages ?? ["en"]),
      }))}
      initialHandId={preferredHand.id}
      initialPreferences={{ ...prefs, handId: preferredHand.id }}
      handStyle={parseHandMetrics(preferredHand.metrics)}
      setup={setup}
    />
  );
}
