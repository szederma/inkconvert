import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { OnboardingClient } from "@/components/OnboardingClient";
import { Alert } from "@/components/ui/Alert";
import type { LetterSample } from "@/components/LettersClient";
import { glyphThumbPath } from "@/lib/enrollment/glyphThumb";
import { languagesFromAcceptLanguage, normalizeLanguageIds } from "@/lib/enrollment/languages";
import { parsePreferences } from "@/lib/ink/preferences";
import { parseHandMetrics } from "@/lib/enrollment/handMetrics";
import type { Stroke } from "@/lib/ink/types";

export const metadata = { title: "Set up · InkConvert" };

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ hand?: string; required?: string; finish?: string; step?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const handId = params.hand;
  const required = params.required === "1";
  const finish = params.finish === "letters" || params.finish === "preferences" ? params.finish : undefined;
  const step = Number.isFinite(Number(params.step)) ? Number(params.step) : undefined;

  let hand = null as {
    id: string;
    name: string;
    status: string;
    coverage: unknown;
    languages: unknown;
  } | null;

  if (handId) {
    const { data } = await supabase
      .from("hands")
      .select("id, name, status, coverage, languages, metrics")
      .eq("user_id", user.id)
      .eq("id", handId)
      .maybeSingle();
    hand = data;
  }

  if (!hand) {
    const { data } = await supabase
      .from("hands")
      .select("id, name, status, coverage, languages, metrics")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    hand = data;
  }

  if (!hand) {
    // One profile per account (unique user_id): if the signup trigger won the race, reuse it.
    const { data: created, error } = await supabase
      .from("hands")
      .insert({
        user_id: user.id,
        name: "My handwriting",
        languages: ["en"],
      })
      .select("id, name, status, coverage, languages, metrics")
      .single();
    hand = created;
    if (!hand && error?.code === "23505") {
      const { data: existing } = await supabase
        .from("hands")
        .select("id, name, status, coverage, languages, metrics")
        .eq("user_id", user.id)
        .maybeSingle();
      hand = existing;
    }
  }

  if (!hand) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <Alert tone="error" title="Couldn’t start setup">
          We couldn’t create a handwriting profile. Refresh the page, or log out and back in,
          then try again.
        </Alert>
      </div>
    );
  }

  const [{ data: glyphRows, error: glyphError }, { data: profile }] = await Promise.all([
    supabase
      .from("glyphs")
      .select("char_key, variant_index, strokes")
      .eq("hand_id", hand.id)
      .eq("user_id", user.id)
      .order("variant_index", { ascending: true }),
    supabase.from("profiles").select("preferences").eq("id", user.id).maybeSingle(),
  ]);
  if (glyphError) console.error("onboarding glyphs", glyphError.message);

  const letters: Record<string, LetterSample[]> = {};
  for (const row of glyphRows ?? []) {
    const char = String(row.char_key).normalize("NFC");
    if (char === " ") continue;
    const thumb = glyphThumbPath(row.strokes as Stroke[]);
    (letters[char] ??= []).push({ variant: Number(row.variant_index), d: thumb?.d ?? "", box: thumb?.box ?? null });
  }

  // If already ready and not forced into training a specific incomplete hand, go create
  if (!required && hand.status === "ready" && !handId) {
    redirect("/create");
  }

  // Suggest browser languages only for a brand-new English-only profile still on step 1.
  // Once the user has saved other languages (or left the languages step), never override.
  const savedLanguages = normalizeLanguageIds((hand.languages as string[] | null) ?? ["en"]);
  const stillDefault = savedLanguages.length === 1 && savedLanguages[0] === "en";
  const untouched = !glyphRows?.length && hand.status !== "ready";
  const onLanguagesStep = step === undefined || step === 0;
  const suggestedLanguages =
    untouched && stillDefault && onLanguagesStep
      ? languagesFromAcceptLanguage((await headers()).get("accept-language"))
      : undefined;

  return (
    <OnboardingClient
      required={required}
      hand={{
        id: hand.id,
        name: hand.name,
        status: hand.status,
        coverage: (hand.coverage as Record<string, number>) ?? {},
        languages: normalizeLanguageIds((hand.languages as string[] | null) ?? ["en"]),
        metrics: parseHandMetrics((hand as { metrics?: unknown }).metrics),
      }}
      suggestedLanguages={suggestedLanguages}
      letters={letters}
      preferences={parsePreferences(profile?.preferences)}
      initialFinishStage={finish}
      initialStepOverride={typeof step === "number" ? step : undefined}
    />
  );
}
