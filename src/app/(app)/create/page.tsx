import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CreateEditor } from "@/components/CreateEditor";
import { SetupWelcome } from "@/components/setup/SetupWelcome";
import { normalizeLanguageIds, sampleTextForLanguages } from "@/lib/enrollment/languages";
import { parsePreferences } from "@/lib/ink/preferences";

export const metadata = { title: "Write · InkConvert" };

export default async function CreatePage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const welcome = (await searchParams).welcome === "1";

  const [{ data: hands }, { data: profile }] = await Promise.all([
    supabase
      .from("hands")
      .select("id, name, status, languages")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true }),
    supabase.from("profiles").select("preferences").eq("id", user.id).maybeSingle(),
  ]);

  const ready = (hands ?? []).filter((h) => h.status === "ready");
  if (!ready.length) redirect("/onboarding?required=1");

  const prefs = parsePreferences(profile?.preferences);
  const preferredHand = ready.find((h) => h.id === prefs.handId) ?? ready[0]!;
  const langs = normalizeLanguageIds(preferredHand.languages ?? ["en"]);

  return (
    <>
      {welcome && <SetupWelcome />}
      <CreateEditor
      hands={ready.map((h) => ({
        id: h.id,
        name: h.name,
        status: h.status,
        languages: normalizeLanguageIds(h.languages ?? ["en"]),
      }))}
      initialHandId={preferredHand.id}
      initialText={sampleTextForLanguages(langs)}
      initialPreferences={{ ...prefs, handId: preferredHand.id }}
      />
    </>
  );
}
