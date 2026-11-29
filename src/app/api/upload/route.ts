import { createClient } from "@/lib/supabase/server";
import { parseCalibrationSheet } from "@/lib/enrollment/parseSheet";
import {
  coverageStats,
  normalizeLanguageIds,
  type LanguageId,
} from "@/lib/enrollment/languages";
import { refreshHandCoverage } from "@/lib/enrollment/handCoverage";
import { mergePersistedMetrics } from "@/lib/enrollment/handMetrics";
import { applyLearnedPen, parsePreferences } from "@/lib/ink/preferences";
import { learnedPenSummary } from "@/lib/enrollment/inferInkStyle";
import {
  baseLetterOf,
  describeOverwritten,
  findOverwrittenSamples,
  inkReference,
  sampleFingerprint,
} from "@/lib/enrollment/sampleChecks";
import {
  identifyInkConvertSheet,
  NOT_INKCONVERT_SHEET_ERROR,
} from "@/lib/enrollment/sheetSpec";
import type { Glyph, Stroke } from "@/lib/ink/types";

async function insertGlyphRows(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: Record<string, unknown>[],
) {
  const chunkSize = 40;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from("glyphs").insert(chunk);
    if (error) throw new Error(error.message);
  }
}

function prepareGlyphs(glyphs: Glyph[]): Glyph[] {
  const out: Glyph[] = [];
  const seenPair = new Set<string>();
  for (const g of glyphs) {
    const key = g.char.normalize("NFC");
    const isPair = [...key].length > 1;
    // Only inked character-box samples are stored; spacing lives in hand metrics.
    if (!key.trim() || !Array.isArray(g.strokes) || g.strokes.length === 0) continue;
    if (isPair) {
      if (seenPair.has(key)) continue;
      seenPair.add(key);
      if (seenPair.size > 48) continue;
    }
    if (!Number.isFinite(g.advance) || g.advance <= 0) continue;
    out.push({ ...g, char: key });
  }
  return out;
}

function likelySheetMismatch(parsed: Awaited<ReturnType<typeof parseCalibrationSheet>>, glyphs: Glyph[]): string | null {
  const weakRatio =
    parsed.assignment.matchedStrokes > 0 ? parsed.assignment.weakMatches / parsed.assignment.matchedStrokes : 0;
  const ambiguousRatio =
    parsed.assignment.matchedStrokes > 0 ? parsed.assignment.ambiguousMatches / parsed.assignment.matchedStrokes : 0;
  const savedChars = new Set(glyphs.map((g) => g.char).filter((c) => c.trim())).size;
  const spacingLearned = parsed.metrics.wordSpacing != null || parsed.metrics.letterSpacing != null;
  const boxMiss = parsed.warnings.some((w) => /none landed inside the writing boxes/i.test(w));
  const matchRatio =
    parsed.strokeCount > 0 ? parsed.assignment.matchedStrokes / parsed.strokeCount : 1;

  // Lots of ink but almost none landed in template boxes → wrong/moved notebook copy.
  if (parsed.strokeCount >= 12 && matchRatio < 0.18) {
    return "This notebook has handwriting, but almost none of it sits in the InkConvert letter boxes. Upload the exact sheet you downloaded from InkConvert (not another GoodNotes notebook), written inside the white boxes.";
  }

  if (savedChars > 0 && weakRatio < 0.42 && ambiguousRatio < 0.36 && matchRatio >= 0.22) return null;

  if (
    parsed.strokeCount > 0 &&
    parsed.assignment.matchedStrokes > 0 &&
    savedChars < 18 &&
    (weakRatio > 0.38 || ambiguousRatio > 0.32)
  ) {
    return "This upload looks misaligned against the InkConvert sheet, so some strokes may belong to the wrong letters. Re-download the latest sheet from this setup, fill that exact file in GoodNotes, then export that notebook as .goodnotes and upload again.";
  }

  if (boxMiss && parsed.strokeCount > 0) {
    return parsed.customSheet
      ? "This file doesn’t look like the selected-letters sheet InkConvert expected. Re-download that sheet from Handwriting, write inside the white boxes, then export that exact notebook as .goodnotes."
      : "Ink was found, but none landed inside the InkConvert writing boxes. Use the sheet you downloaded here, write inside the white boxes, then export that exact notebook as .goodnotes.";
  }

  if (parsed.sentencesFilled > 0 && !spacingLearned && savedChars < 8) {
    return "We found handwriting, but couldn’t match it confidently to the expected boxes and sentence lines. Make sure you upload the InkConvert sheet itself, not another notebook copy or an older export.";
  }

  if (weakRatio > 0.55 || ambiguousRatio > 0.45) {
    return "We found handwriting, but too much of it sits between boxes or matches multiple letter regions, so InkConvert could read some letters incorrectly. Please upload the exact current sheet export rather than a moved, cropped, or older notebook copy.";
  }

  return null;
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return Response.json({ error: "Your session expired. Please log in again." }, { status: 401 });
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return Response.json(
        { error: "Couldn’t read that upload. Try again with a smaller .goodnotes file." },
        { status: 400 },
      );
    }

    const file = form.get("file");
    const handId = String(form.get("handId") ?? "");
    const langs = normalizeLanguageIds(form.get("langs") ?? form.get("languages") ?? "en");

    if (!(file instanceof File) || !handId) {
      return Response.json({ error: "Choose a handwriting profile and a .goodnotes file." }, { status: 400 });
    }
    const fileName = (file.name || "upload.goodnotes").toLowerCase();
    if (fileName.endsWith(".pdf") || fileName.endsWith(".png") || fileName.endsWith(".jpg") || fileName.endsWith(".jpeg")) {
      return Response.json(
        { error: "Upload a .goodnotes file (not a PDF or screenshot)." },
        { status: 400 },
      );
    }
    if (!fileName.endsWith(".goodnotes") && !fileName.includes("goodnotes")) {
      // Some mobile shares drop the extension — still allow octet-stream uploads.
      if (file.type && !/octet-stream|zip|goodnotes|application\/zip/i.test(file.type)) {
        return Response.json(
          { error: "Upload a .goodnotes file exported from GoodNotes." },
          { status: 400 },
        );
      }
    }
    if (file.size < 64) {
      return Response.json({ error: "That file looks empty. Export again from GoodNotes." }, { status: 400 });
    }
    if (file.size > 50 * 1024 * 1024) {
      return Response.json(
        { error: "That file is too large (max 50 MB). Export only the character sheet notebook." },
        { status: 400 },
      );
    }

    const { data: hand } = await supabase
      .from("hands")
      .select("id, coverage, languages, metrics")
      .eq("id", handId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!hand) {
      return Response.json(
        { error: "That handwriting profile wasn’t found. Refresh and try again." },
        { status: 404 },
      );
    }

    const buf = new Uint8Array(await file.arrayBuffer());

    // Hard gate: only InkConvert downloads embed the sheet marker. Ordinary notebooks are rejected.
    if (!identifyInkConvertSheet(buf)) {
      return Response.json({ error: NOT_INKCONVERT_SHEET_ERROR }, { status: 400 });
    }

    // Archive is best-effort — never block learning on storage.
    const storagePath = `${user.id}/${handId}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
    const { error: upErr } = await supabase.storage
      .from("calibrations")
      .upload(storagePath, buf, { contentType: "application/octet-stream", upsert: false });
    if (upErr) {
      console.error("calibration storage", upErr.message);
    }

    let uploadRowId: string | null = null;
    if (!upErr) {
      const { data: uploadRow, error: rowErr } = await supabase
        .from("calibration_uploads")
        .insert({
          hand_id: handId,
          user_id: user.id,
          storage_path: storagePath,
          parse_status: "processing",
        })
        .select("id")
        .single();
      if (rowErr) console.error("calibration_uploads", rowErr.message);
      else uploadRowId = uploadRow.id;
    }

    let parsed;
    try {
      parsed = parseCalibrationSheet(buf, langs as LanguageId[]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Parse failed";
      console.error("parseCalibrationSheet", msg);
      if (uploadRowId) {
        await supabase
          .from("calibration_uploads")
          .update({ parse_status: "error", error: msg })
          .eq("id", uploadRowId);
      }
      const isTemplateReject =
        msg === NOT_INKCONVERT_SHEET_ERROR || /isn.?t an inkconvert character sheet/i.test(msg);
      return Response.json(
        {
          error: isTemplateReject
            ? NOT_INKCONVERT_SHEET_ERROR
            : "We couldn’t read that .goodnotes file. Re-download the template, write in GoodNotes, then Share/Export as .goodnotes (not PDF) and upload again.",
        },
        { status: 400 },
      );
    }

    const glyphs = prepareGlyphs(parsed.glyphs);
    if (parsed.fullSheet) {
      const sheetLangs = normalizeLanguageIds(parsed.fullSheet.langs);
      const sameLangs =
        sheetLangs.length === langs.length && sheetLangs.every((id, i) => id === langs[i]);
      if (!sameLangs) {
        const expected = langs.join(", ");
        const got = sheetLangs.join(", ");
        const error = `This upload came from a different InkConvert sheet (${got}) than this profile expects (${expected}). Download the matching sheet for this profile and upload that exact .goodnotes file.`;
        if (uploadRowId) {
          await supabase.from("calibration_uploads").update({ parse_status: "error", error }).eq("id", uploadRowId);
        }
        return Response.json({ error }, { status: 400 });
      }
    }
    const mismatch = likelySheetMismatch(parsed, glyphs);
    if (mismatch) {
      if (uploadRowId) {
        await supabase.from("calibration_uploads").update({ parse_status: "error", error: mismatch }).eq("id", uploadRowId);
      }
      return Response.json({ error: mismatch }, { status: 400 });
    }

    // Accented samples are measured against their plain letter (í against i), from this file or saved.
    const bases = [...new Set(glyphs.map((g) => baseLetterOf(g.char)).filter((c): c is string => c !== null))];
    let savedBases: { char: string; strokes: Stroke[] }[] = [];
    if (bases.length) {
      const { data } = await supabase
        .from("glyphs")
        .select("char_key, strokes")
        .eq("hand_id", handId)
        .in("char_key", bases);
      savedBases = (data ?? []).map((r) => ({
        char: String(r.char_key).normalize("NFC"),
        strokes: Array.isArray(r.strokes) ? (r.strokes as Stroke[]) : [],
      }));
    }
    const overwritten = findOverwrittenSamples(glyphs, inkReference([...glyphs, ...savedBases]));
    const cleanGlyphs = glyphs.filter((g) => !overwritten.has(g));
    const overwrittenWarning = describeOverwritten(overwritten, cleanGlyphs, parsed.sheetChars ?? []);

    // "Redo" sheets replace old samples, but only for letters actually rewritten in this file.
    let replacedChars: string[] = [];
    if (parsed.customSheet?.replace && cleanGlyphs.length) {
      replacedChars = [...new Set(cleanGlyphs.map((g) => g.char).filter((c) => c !== " "))];
      const { error: delErr } = await supabase
        .from("glyphs")
        .delete()
        .eq("hand_id", handId)
        .eq("user_id", user.id)
        .in("char_key", replacedChars);
      if (delErr) {
        console.error("glyphs replace", delErr.message);
        return Response.json(
          { error: "Couldn’t replace your old samples. Please try uploading again." },
          { status: 500 },
        );
      }
    }

    // Older uploads stored the sentence word gap as a " " sample; it now lives only in metrics.
    const { error: spaceErr } = await supabase
      .from("glyphs")
      .delete()
      .eq("hand_id", handId)
      .eq("user_id", user.id)
      .eq("char_key", " ");
    if (spaceErr) console.error("glyphs space cleanup", spaceErr.message);

    const uploadChars = [...new Set(cleanGlyphs.map((g) => g.char))];
    const existing = uploadChars.length
      ? await supabase
          .from("glyphs")
          .select("char_key, variant_index, strokes")
          .eq("hand_id", handId)
          .in("char_key", uploadChars)
      : { data: [], error: null };
    if (existing.error) {
      console.error("glyphs select", existing.error.message);
      return Response.json(
        { error: "Couldn’t read your saved samples. Please try again." },
        { status: 500 },
      );
    }

    const used = new Map<string, number>();
    const savedPrints = new Set<string>();
    for (const g of existing.data ?? []) {
      const k = String(g.char_key).normalize("NFC");
      used.set(k, Math.max(used.get(k) ?? -1, Number(g.variant_index)));
      if (Array.isArray(g.strokes)) savedPrints.add(sampleFingerprint(k, g.strokes as Stroke[]));
    }

    // The same file uploaded again would only add identical copies, which make writing look stamped.
    const freshGlyphs = cleanGlyphs.filter((g) => {
      const print = sampleFingerprint(g.char, g.strokes);
      if (savedPrints.has(print)) return false;
      savedPrints.add(print);
      return true;
    });
    const duplicateCount = cleanGlyphs.length - freshGlyphs.length;

    const rows = freshGlyphs.map((g) => {
      const next = (used.get(g.char) ?? -1) + 1;
      used.set(g.char, next);
      return {
        hand_id: handId,
        user_id: user.id,
        char_key: g.char,
        variant_index: next,
        advance: g.advance,
        strokes: g.strokes,
      };
    });

    try {
      if (rows.length) await insertGlyphRows(supabase, rows);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "insert failed";
      console.error("glyphs insert", msg);
      if (uploadRowId) {
        await supabase
          .from("calibration_uploads")
          .update({ parse_status: "error", error: msg })
          .eq("id", uploadRowId);
      }
      return Response.json(
        {
          error:
            "Couldn’t save the handwriting samples from that file. Try uploading again, or export a fresh .goodnotes from GoodNotes.",
        },
        { status: 500 },
      );
    }

    let coverage: Record<string, number> = {};
    let stats = coverageStats(coverage, langs);
    let status: "ready" | "incomplete" = "incomplete";
    try {
      ({ coverage, stats, status } = await refreshHandCoverage(supabase, handId, langs));
    } catch (e) {
      console.error("glyphs coverage", e instanceof Error ? e.message : e);
    }

    // Keep prior metrics; this upload overwrites only fields it could learn
    // (sentences → spacing; any ink → slant / tremor / size rhythm).
    const nextMetrics = mergePersistedMetrics(hand.metrics, parsed.metrics);

    const handPatch: Record<string, unknown> = {
      coverage,
      status,
      languages: langs,
      metrics: nextMetrics,
      updated_at: new Date().toISOString(),
    };
    let { error: handErr } = await supabase.from("hands").update(handPatch).eq("id", handId);
    if (handErr && /metrics/i.test(handErr.message)) {
      delete handPatch.metrics;
      ({ error: handErr } = await supabase.from("hands").update(handPatch).eq("id", handId));
    }
    if (handErr) {
      console.error("hands update", handErr.message);
      // Glyphs already saved — still report success with a note.
    }

    if (uploadRowId) {
      await supabase.from("calibration_uploads").update({ parse_status: "done" }).eq("id", uploadRowId);
    }

    // Apply detected pen / tip / ink colour to profile preferences (user can still change them).
    let appliedPen: ReturnType<typeof learnedPenSummary> | null = null;
    if (parsed.learnedPen && rows.length > 0) {
      try {
        const { data: profile } = await supabase
          .from("profiles")
          .select("preferences")
          .eq("id", user.id)
          .maybeSingle();
        const nextPrefs = applyLearnedPen(parsePreferences(profile?.preferences), parsed.learnedPen);
        const { error: prefErr } = await supabase.from("profiles").upsert(
          { id: user.id, preferences: nextPrefs },
          { onConflict: "id" },
        );
        if (prefErr) console.error("preferences from upload", prefErr.message);
        else appliedPen = learnedPenSummary(parsed.learnedPen);
      } catch (e) {
        console.error("preferences from upload", e instanceof Error ? e.message : e);
      }
    }

    const warnings = [...parsed.warnings];
    if (rows.length === 0 && duplicateCount > 0 && !overwrittenWarning) {
      warnings.unshift("You already uploaded this file, so nothing new was added.");
    } else if (rows.length === 0 && !overwrittenWarning) {
      warnings.unshift(
        "No new letter samples were saved from this file. Write inside the boxes, then export as .goodnotes and try again.",
      );
    } else if (parsed.customSheet) {
      const asked = parsed.customSheet.chars.length;
      const got = new Set(cleanGlyphs.map((g) => g.char)).size;
      if (got < asked) {
        warnings.unshift(`${got} of ${asked} letters from this sheet were filled in — the rest are unchanged.`);
      }
    } else if (!stats.ready) {
      warnings.unshift(
        `Partial upload saved (${stats.requiredHave}/${stats.requiredTotal} required). You can keep filling and upload again.`,
      );
    }

    if (
      !parsed.customSheet &&
      parsed.sentencesFilled > 0 &&
      parsed.metrics.wordSpacing == null &&
      parsed.metrics.letterSpacing == null
    ) {
      warnings.unshift(
        "Sentence lines had ink, but spacing couldn’t be read clearly. Write the full sentence on the baseline with natural word gaps, then upload again.",
      );
    } else if (parsed.sentencesFilled > 0 && (parsed.metrics.wordSpacing != null || parsed.metrics.letterSpacing != null)) {
      warnings.unshift(
        `Learned your writing rhythm from ${parsed.sentencesFilled} sentence line${parsed.sentencesFilled === 1 ? "" : "s"} (letter & word spacing${parsed.metrics.slant != null ? ", slant" : ""}). Letter shapes come only from the boxes.`,
      );
    }
    if (duplicateCount > 0 && rows.length > 0) {
      warnings.unshift(
        `${duplicateCount} sample${duplicateCount === 1 ? " was" : "s were"} already saved from an earlier upload of this file, so ${duplicateCount === 1 ? "it was" : "they were"} skipped.`,
      );
    }
    if (overwrittenWarning) warnings.unshift(overwrittenWarning);

    const addedChars = [...new Set(rows.map((r) => String(r.char_key)))].sort((a, b) =>
      a.localeCompare(b, "en", { sensitivity: "variant" }),
    );

    return Response.json({
      ok: true,
      glyphsAdded: rows.length,
      addedChars,
      sheet: parsed.customSheet ? "custom" : "full",
      replacedChars,
      coverage,
      languages: langs,
      status,
      metrics: nextMetrics,
      sentencesFilled: parsed.sentencesFilled,
      learnedPen: parsed.learnedPen ?? null,
      penApplied: appliedPen,
      partial: !stats.ready,
      stats: {
        requiredHave: stats.requiredHave,
        requiredTotal: stats.requiredTotal,
        allHave: stats.allHave,
        allTotal: stats.allTotal,
        pctRequired: stats.pctRequired,
        missingRequired: stats.missingRequired.slice(0, 64),
      },
      warnings,
    });
  } catch (e) {
    console.error("upload", e);
    return Response.json(
      { error: "Upload failed unexpectedly. Please try again in a moment." },
      { status: 500 },
    );
  }
}
