import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LettersClient, type LetterSample } from "@/components/LettersClient";
import { glyphThumbPath } from "@/lib/enrollment/glyphThumb";
import { normalizeLanguageIds } from "@/lib/enrollment/languages";
import type { Stroke } from "@/lib/ink/types";

export const metadata = { title: "Handwriting · InkConvert" };

function parseAddChars(raw: string | string[] | undefined): string[] {
  if (raw == null) return [];
  const text = Array.isArray(raw) ? raw[0] : raw;
  if (!text) return [];
  try {
    const parsed = JSON.parse(text) as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .map((c) => String(c).normalize("NFC"))
        .filter((c) => c && c !== " " && !c.startsWith("__"));
    }
  } catch {
    /* plain text fallback */
  }
  return text
    .normalize("NFC")
    .split(/[\s,]+/)
    .map((c) => c.normalize("NFC"))
    .filter((c) => c && c !== " " && !c.startsWith("__"));
}

export default async function LettersPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string; add?: string | string[] }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/letters");
  const params = await searchParams;
  const setup = params.setup === "1";
  const initialAddChars = parseAddChars(params.add);

  const { data: hand } = await supabase
    .from("hands")
    .select("id, status, languages")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!hand) redirect("/onboarding");

  const { data: rows, error } = await supabase
    .from("glyphs")
    .select("char_key, variant_index, strokes")
    .eq("hand_id", hand.id)
    .eq("user_id", user.id)
    .order("variant_index", { ascending: true });
  if (error) console.error("letters glyphs", error.message);

  const letters: Record<string, LetterSample[]> = {};
  for (const row of rows ?? []) {
    const char = String(row.char_key).normalize("NFC");
    if (char === " ") continue;
    const thumb = glyphThumbPath(row.strokes as Stroke[]);
    (letters[char] ??= []).push({ variant: Number(row.variant_index), d: thumb?.d ?? "", box: thumb?.box ?? null });
  }

  return (
    <LettersClient
      handId={hand.id}
      status={String(hand.status)}
      languages={normalizeLanguageIds(hand.languages ?? ["en"])}
      letters={letters}
      loadFailed={Boolean(error)}
      setup={setup}
      initialAddChars={initialAddChars}
    />
  );
}
