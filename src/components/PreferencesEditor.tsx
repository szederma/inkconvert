"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SetupTrail } from "@/components/setup/SetupTrail";
import { SetupFinishGuide } from "@/components/setup/SetupFinishGuide";
import { ArrowLeftIcon, ArrowRightIcon, SpinnerIcon } from "@/components/onboarding/icons";
import {
  joinPaperId,
  splitPaperId,
  type PaperColorId,
  type PaperStyleId,
} from "@/lib/ink/types";
import { INK_COLORS, inkColorHex, type InkColorId } from "@/lib/ink/papers";
import { PEN_SIZE_PRESETS, PEN_TOOLS, type PenSizeId, type PenToolId } from "@/lib/ink/pens";
import {
  DEFAULT_PREFERENCES,
  normalizeHex,
  parsePreferences,
  type CreatePreferences,
} from "@/lib/ink/preferences";
import { fetchSuccessHandSample } from "@/lib/ink/successSample";
import type { HandMetrics } from "@/lib/enrollment/handMetrics";
import { SPACING_FEELS, spacingPresetById, type SpacingFeelId } from "@/lib/ink/spacing";
import type { LanguageId } from "@/lib/enrollment/languages";
import { useInkPreview } from "@/hooks/useInkPreview";
import { InkPreviewPanel } from "@/components/InkPreviewPanel";
import { LearnedHandCard } from "@/components/LearnedHandCard";
import {
  PaperTypePicker,
  SpacingSample,
  SpacingSlider,
  StrokeSample,
} from "@/components/preferenceControls";

type Hand = { id: string; name: string; status: string; languages: LanguageId[] };

const PREVIEW_SAMPLE =
  "Dear Anna,\n\nThanks again for yesterday, it was really lovely to catch up. This is how your notes look with this paper, pen and ink.\n\nBest wishes,\nMark";

function customSizeMmInitial(mm: number | undefined): boolean {
  return mm != null && !PEN_SIZE_PRESETS.some((s) => s.bodyWidthMm === mm);
}

export function PreferencesEditor({
  hands,
  initialHandId,
  initialPreferences,
  handStyle = {},
  setup = false,
  embedded = false,
  onBackToLetters,
  onSetupComplete,
}: {
  hands: Hand[];
  initialHandId?: string;
  initialPreferences?: CreatePreferences;
  handStyle?: HandMetrics;
  /** Guided finish after upload: save, then continue to Create. */
  setup?: boolean;
  /** Embedded inside onboarding rather than rendered as its own page. */
  embedded?: boolean;
  onBackToLetters?: () => void;
  /** When set, finish calls this instead of navigating to /create (success ceremony). */
  onSetupComplete?: (payload: {
    preferences: CreatePreferences;
    /** Cropped success lines in the user’s hand — null when required letters are missing. */
    handSvg: string | null;
  }) => void;
}) {
  const router = useRouter();
  const [finishing, setFinishing] = useState(false);
  const prefs0 = parsePreferences(initialPreferences ?? DEFAULT_PREFERENCES);
  // One handwriting profile per account.
  const handId = hands[0]?.id || initialHandId || "";
  const initialPaper = splitPaperId(prefs0.paperId);
  const [paperStyle, setPaperStyle] = useState<PaperStyleId>(initialPaper.style);
  const [paperColor, setPaperColor] = useState<PaperColorId>(initialPaper.color);
  const paperId = joinPaperId(paperStyle, paperColor);
  const [penTool, setPenTool] = useState<PenToolId>(prefs0.penTool);
  const [penSizeId, setPenSizeId] = useState<PenSizeId>(prefs0.penSizeId);
  const [customSizeMm, setCustomSizeMm] = useState<string>(
    customSizeMmInitial(prefs0.penSizeMm) ? String(prefs0.penSizeMm) : "",
  );
  const [headingSizeMm, setHeadingSizeMm] = useState<string>(
    prefs0.headingSizeMm != null ? String(prefs0.headingSizeMm) : "",
  );
  const [colorId, setColorId] = useState<InkColorId | "custom">(prefs0.colorId);
  const [customColor, setCustomColor] = useState(prefs0.customColor ?? "#1f478e");
  const [spacingFeel, setSpacingFeel] = useState<SpacingFeelId>(prefs0.spacingFeel);
  const [wordSpacingScale, setWordSpacingScale] = useState(prefs0.wordSpacingScale);
  const [letterSpacingBoost, setLetterSpacingBoost] = useState(prefs0.letterSpacingBoost);
  const [naturalness, setNaturalness] = useState(prefs0.naturalness);
  const [useLearnedSpacing, setUseLearnedSpacing] = useState(prefs0.useLearnedSpacing);
  const [seed] = useState(prefs0.seed);
  const [showSpacing, setShowSpacing] = useState(prefs0.spacingFeel === "custom");
  const [showTipSizes, setShowTipSizes] = useState(
    prefs0.headingSizeMm != null || customSizeMmInitial(prefs0.penSizeMm),
  );
  const [learnedPen] = useState(prefs0.learnedPen);
  const [penSource, setPenSource] = useState<"upload" | "manual" | undefined>(prefs0.penSource);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  const saveTimer = useRef<number | null>(null);
  const prefsHydrated = useRef(false);

  function markPenManual() {
    setPenSource("manual");
  }

  const activeTool = PEN_TOOLS.find((t) => t.id === penTool)!;
  const bodyMm =
    customSizeMm.trim() !== ""
      ? Number(customSizeMm)
      : (PEN_SIZE_PRESETS.find((s) => s.id === penSizeId)?.bodyWidthMm ?? 0.3);
  const headingMm =
    headingSizeMm.trim() !== "" ? Number(headingSizeMm) : Math.round(bodyMm * 1.75 * 100) / 100;
  const inkHex =
    colorId === "custom" ? (normalizeHex(customColor) ?? "#1e1b1b") : inkColorHex(colorId);

  function restoreUploadedPen() {
    if (!learnedPen) return;
    setPenTool(learnedPen.penTool);
    setPenSizeId(learnedPen.penSizeId);
    setCustomSizeMm(
      PEN_SIZE_PRESETS.some((s) => s.bodyWidthMm === learnedPen.penSizeMm)
        ? ""
        : String(learnedPen.penSizeMm),
    );
    if (learnedPen.customColor) {
      setColorId("custom");
      setCustomColor(learnedPen.customColor);
    } else {
      setColorId(learnedPen.colorId);
    }
    setPenSource("upload");
  }

  const preferences: CreatePreferences = useMemo(
    () => ({
      handId,
      paperId,
      penTool,
      penSizeId,
      penSizeMm: Number.isFinite(bodyMm) ? bodyMm : 0.3,
      headingSizeMm: Number.isFinite(headingMm) ? headingMm : undefined,
      colorId,
      customColor: colorId === "custom" ? inkHex : undefined,
      spacingFeel,
      wordSpacingScale,
      letterSpacingBoost,
      naturalness,
      useLearnedSpacing,
      seed,
      learnedPen,
      penSource,
    }),
    [
      handId,
      paperId,
      penTool,
      penSizeId,
      bodyMm,
      headingMm,
      colorId,
      inkHex,
      spacingFeel,
      wordSpacingScale,
      letterSpacingBoost,
      naturalness,
      useLearnedSpacing,
      seed,
      learnedPen,
      penSource,
    ],
  );

  const inkPayload = useMemo(
    () => ({
      text: PREVIEW_SAMPLE,
      handId,
      paperId,
      penTool,
      penSizeId: customSizeMm.trim() ? undefined : penSizeId,
      penSizeMm: Number.isFinite(bodyMm) ? bodyMm : 0.3,
      headingSizeMm: Number.isFinite(headingMm) ? headingMm : undefined,
      colorId,
      customColor: colorId === "custom" ? inkHex : undefined,
      spacingFeel,
      wordSpacingScale,
      letterSpacingBoost,
      naturalness,
      useLearnedSpacing,
      learnedPen,
      seed,
    }),
    [
      handId,
      paperId,
      penTool,
      penSizeId,
      learnedPen,
      customSizeMm,
      bodyMm,
      headingMm,
      colorId,
      inkHex,
      spacingFeel,
      wordSpacingScale,
      letterSpacingBoost,
      naturalness,
      useLearnedSpacing,
      seed,
    ],
  );

  const preview = useInkPreview(inkPayload, Boolean(handId));

  async function persist(prefs: CreatePreferences): Promise<boolean> {
    setSaveState("saving");
    try {
      const res = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferences: prefs }),
      });
      if (!res.ok) throw new Error("save failed");
      setSaveState("saved");
      window.setTimeout(() => setSaveState((s) => (s === "saved" ? "idle" : s)), 1600);
      return true;
    } catch {
      setSaveState("error");
      return false;
    }
  }

  const savePreferences = useEffectEvent((prefs: CreatePreferences) => persist(prefs));

  async function finishSetup() {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    setFinishing(true);
    const nextPrefs = { ...preferences, handId: handId || preferences.handId };
    if (await persist(nextPrefs)) {
      if (onSetupComplete) {
        // Prefetch success ink while finishing so the ceremony page is instant.
        let handSvg: string | null = null;
        try {
          const sample = await fetchSuccessHandSample(nextPrefs);
          handSvg = sample?.complete && sample.svg ? sample.svg : null;
        } catch {
          handSvg = null;
        }
        onSetupComplete({ preferences: nextPrefs, handSvg });
        setFinishing(false);
      } else {
        router.push("/create?welcome=1");
      }
    } else {
      setFinishing(false);
    }
  }

  useEffect(() => {
    if (!prefsHydrated.current) {
      prefsHydrated.current = true;
      return;
    }
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void savePreferences(preferences);
    }, 450);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [preferences]);

  function applySpacingPreset(id: SpacingFeelId) {
    const preset = spacingPresetById(id);
    if (!preset) {
      setSpacingFeel("custom");
      return;
    }
    setSpacingFeel(preset.id);
    setWordSpacingScale(preset.wordSpacingScale);
    setLetterSpacingBoost(preset.letterSpacingBoost);
    setNaturalness(preset.naturalness);
    setUseLearnedSpacing(preset.useLearned);
  }

  function markSpacingCustom() {
    setSpacingFeel("custom");
  }

  return (
    <div className={`fade-in space-y-6 ${embedded ? "setup-embedded-preferences" : ""}`}>
      {setup && !embedded && <SetupTrail current={2} />}
      {!embedded && setup && <SetupFinishGuide current="preferences" />}
      <div className="setup-pref-header flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-3">
        <div className="min-w-0 max-w-xl flex-1 basis-[16rem]">
          {!embedded && setup && (
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-ink-faint">Step 3 of 4</p>
          )}
          <h1
            className={`font-display leading-tight text-ink ${embedded ? "text-[1.5rem] sm:text-[1.85rem] md:text-3xl" : "text-3xl sm:text-4xl"}`}
            data-step-heading
            tabIndex={-1}
          >
            {setup ? (embedded ? "Make the notes look right" : "Choose how your notes look") : "Style"}
          </h1>
          <p className="mt-1 text-[0.95rem] leading-relaxed text-ink-muted sm:text-base">
            {setup
              ? "Pen and ink are matched from your upload. Pick your paper, check the preview, then finish. You can change everything later."
              : "Paper, pen, ink and spacing for everything you write. Changes save automatically."}
          </p>
        </div>
        <div className="setup-pref-actions flex w-full flex-col gap-2.5 sm:ml-auto sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-3">
          <span className="order-first min-h-[1rem] text-left text-xs text-ink-faint sm:order-none sm:min-w-[5.5rem] sm:text-right" aria-live="polite">
            {saveState === "saving"
              ? "Saving…"
              : saveState === "saved"
                ? "Saved"
                : saveState === "error"
                  ? "Couldn’t save"
                  : ""}
          </span>
          {setup ? (
            <>
              {embedded ? (
                <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onBackToLetters}>
                  <ArrowLeftIcon /> Back
                </button>
              ) : (
                <Link href="/letters?setup=1" className="btn btn-secondary w-full sm:w-auto">
                  <ArrowLeftIcon /> Back
                </Link>
              )}
              <button
                type="button"
                className="btn btn-primary w-full sm:w-auto"
                disabled={finishing}
                onClick={() => void finishSetup()}
              >
                {finishing ? (
                  <>
                    <SpinnerIcon /> Preparing…
                  </>
                ) : (
                  <>
                    {embedded ? "Finish setup" : "Save and start writing"} <ArrowRightIcon />
                  </>
                )}
              </button>
            </>
          ) : (
            <Link href="/create" className="btn btn-primary w-full sm:w-auto">
              Back to writing
            </Link>
          )}
        </div>
      </div>

      <LearnedHandCard
        pen={learnedPen}
        style={handStyle}
        styleActive={useLearnedSpacing}
        penSource={penSource}
        onRestore={restoreUploadedPen}
      />

      <div
        className={`grid items-start gap-5 ${
          embedded
            ? "lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]"
            : "split:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]"
        }`}
      >
        <section className="panel min-w-0 space-y-5 p-4 sm:p-5">
          <PaperTypePicker
            paperStyle={paperStyle}
            paperColor={paperColor}
            onStyle={setPaperStyle}
            onColor={setPaperColor}
          />

          <div className="space-y-3 border-t border-line pt-4">
            <div>
              <p className="font-medium text-ink">Pen</p>
              <p className="mt-0.5 text-xs text-ink-faint">
                Used for every page you write and download
                {penSource === "upload" ? " · matched to your upload" : ""}.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {PEN_TOOLS.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  className={`rounded-[8px] border px-3 py-2.5 text-left transition ${
                    penTool === tool.id
                      ? "border-accent bg-accent/5 ring-1 ring-accent/30"
                      : "border-line bg-white/40 hover:border-ink-faint"
                  }`}
                  onClick={() => {
                    setPenTool(tool.id);
                    markPenManual();
                  }}
                  aria-pressed={penTool === tool.id}
                >
                  <span className="block text-sm font-semibold text-ink">{tool.label}</span>
                  <span className="mt-0.5 block text-xs text-ink-muted">{tool.description}</span>
                  <div className="mt-2">
                    <StrokeSample mm={bodyMm * (tool.id === "brush" ? 1.35 : 1)} color={inkHex} />
                  </div>
                </button>
              ))}
            </div>
            <p className="text-sm font-medium text-ink-muted">Tip size</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {PEN_SIZE_PRESETS.map((s) => {
                const selected = customSizeMm.trim() === "" && penSizeId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setCustomSizeMm("");
                      setPenSizeId(s.id);
                      markPenManual();
                    }}
                    className={`rounded-[8px] border px-2 py-2 text-center transition ${
                      selected
                        ? "border-accent bg-accent/5 ring-1 ring-accent/30"
                        : "border-line bg-white/40 hover:border-ink-faint"
                    }`}
                    aria-pressed={selected}
                  >
                    <StrokeSample mm={s.bodyWidthMm} color={inkHex} />
                    <span className="mt-1 block text-[11px] font-semibold text-ink">{s.label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="text-sm font-medium text-accent hover:underline"
              aria-expanded={showTipSizes}
              onClick={() => setShowTipSizes((v) => !v)}
            >
              {showTipSizes ? "Hide exact sizes" : "Set an exact size"}
            </button>
            {showTipSizes && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1.5 text-sm">
                  <span className="font-medium text-ink-muted">Tip size (mm)</span>
                  <input
                    className="field"
                    type="number"
                    min={0.1}
                    max={2.5}
                    step={0.05}
                    placeholder={String(bodyMm)}
                    value={customSizeMm}
                    onChange={(e) => {
                      setCustomSizeMm(e.target.value);
                      markPenManual();
                    }}
                  />
                </label>
                <label className="block space-y-1.5 text-sm">
                  <span className="font-medium text-ink-muted">Heading tip (mm)</span>
                  <input
                    className="field"
                    type="number"
                    min={0.1}
                    max={3}
                    step={0.05}
                    placeholder={`Auto ${headingMm}`}
                    value={headingSizeMm}
                    onChange={(e) => setHeadingSizeMm(e.target.value)}
                  />
                </label>
              </div>
            )}
            <p className="text-xs text-ink-faint">
              {activeTool.label} · {Number.isFinite(bodyMm) ? bodyMm.toFixed(2) : "?"} mm
            </p>
          </div>

          <div className="space-y-3 border-t border-line pt-4">
            <div>
              <p className="font-medium text-ink">Ink colour</p>
              <p className="mt-0.5 text-xs text-ink-faint">Preset swatches or any custom colour.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {INK_COLORS.map((c) => {
                const selected = colorId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    title={c.label}
                    aria-label={c.label}
                    aria-pressed={selected}
                    onClick={() => {
                      setColorId(c.id);
                      markPenManual();
                    }}
                    className={`relative h-9 w-9 rounded-full border-2 transition pointer-coarse:h-11 pointer-coarse:w-11 ${
                      selected ? "border-ink scale-110" : "border-white shadow-sm hover:scale-105"
                    }`}
                    style={{ background: c.hex }}
                  >
                    {selected && (
                      <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-white drop-shadow">
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
              <label
                className={`relative flex h-9 w-9 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 transition pointer-coarse:h-11 pointer-coarse:w-11 ${
                  colorId === "custom" ? "border-ink scale-110" : "border-dashed border-line hover:border-ink-faint"
                }`}
                title="Custom colour"
              >
                <span
                  className="absolute inset-0"
                  style={{
                    background:
                      colorId === "custom"
                        ? inkHex
                        : "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)",
                  }}
                />
                <input
                  type="color"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  value={normalizeHex(customColor) ?? "#1f478e"}
                  onChange={(e) => {
                    setCustomColor(e.target.value);
                    setColorId("custom");
                    markPenManual();
                  }}
                  aria-label="Custom ink colour"
                />
              </label>
            </div>
            {colorId === "custom" && (
              <label className="flex items-center gap-2 text-sm">
                <span className="font-medium text-ink-muted">Hex</span>
                <input
                  className="field max-w-[9rem] font-mono text-sm"
                  value={customColor}
                  onChange={(e) => {
                    setCustomColor(e.target.value);
                    if (normalizeHex(e.target.value)) setColorId("custom");
                    markPenManual();
                  }}
                />
              </label>
            )}
          </div>

          <div className="space-y-4 border-t border-line pt-4">
            <div>
              <p className="font-medium text-ink">Spacing</p>
              <p className="mt-0.5 text-xs text-ink-faint">
                How close your letters and words sit. Pick the one that looks most like you.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SPACING_FEELS.map((s) => {
                const selected = spacingFeel === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => applySpacingPreset(s.id)}
                    className={`rounded-[8px] border px-2 py-2 text-center transition ${
                      selected
                        ? "border-accent bg-accent/5 ring-1 ring-accent/30"
                        : "border-line bg-white/40 hover:border-ink-faint"
                    }`}
                    aria-pressed={selected}
                  >
                    <SpacingSample letterBoost={s.letterSpacingBoost} wordScale={s.wordSpacingScale} />
                    <span className="mt-1 block text-xs font-semibold text-ink">{s.label}</span>
                    <span className="block text-[10px] leading-snug text-ink-faint">{s.description}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="text-sm font-medium text-accent hover:underline"
              aria-expanded={showSpacing}
              onClick={() => setShowSpacing((v) => !v)}
            >
              {showSpacing ? "Hide fine-tuning" : "Fine-tune spacing"}
            </button>
            {showSpacing && (
              <div className="space-y-4 rounded-[8px] border border-line bg-white/35 p-3">
                <SpacingSlider
                  label="Letter spacing"
                  hint={`${letterSpacingBoost >= 0 ? "+" : ""}${letterSpacingBoost.toFixed(3)}`}
                  min={-0.28}
                  max={0.12}
                  step={0.005}
                  value={letterSpacingBoost}
                  onChange={(v) => {
                    markSpacingCustom();
                    setLetterSpacingBoost(v);
                  }}
                  leftCaption="Much closer"
                  rightCaption="More open"
                />
                <SpacingSlider
                  label="Word spacing"
                  hint={`${Math.round(wordSpacingScale * 100)}%`}
                  min={0.65}
                  max={1.4}
                  step={0.01}
                  value={wordSpacingScale}
                  onChange={(v) => {
                    markSpacingCustom();
                    setWordSpacingScale(v);
                  }}
                  leftCaption="Tighter"
                  rightCaption="Airier"
                />
                <SpacingSlider
                  label="Naturalness"
                  hint={naturalness < 0.7 ? "Steadier" : naturalness > 1.25 ? "Livelier" : "Balanced"}
                  min={0.35}
                  max={1.65}
                  step={0.05}
                  value={naturalness}
                  onChange={(v) => {
                    markSpacingCustom();
                    setNaturalness(v);
                  }}
                  leftCaption="More even"
                  rightCaption="More handwritten"
                />
                <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)] pointer-coarse:mt-0.5 pointer-coarse:h-5 pointer-coarse:w-5"
                    checked={useLearnedSpacing}
                    onChange={(e) => {
                      markSpacingCustom();
                      setUseLearnedSpacing(e.target.checked);
                    }}
                  />
                  <span>
                    <span className="font-medium text-ink">Use spacing from my character sheet</span>
                    <span className="mt-0.5 block text-xs text-ink-faint">
                      Turns on the word & letter rhythm learned from your sentence lines.
                    </span>
                  </span>
                </label>
                <div className="overflow-hidden rounded-[6px] border border-line bg-[var(--paper)] px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                    Live spacing feel
                  </p>
                  <SpacingSample letterBoost={letterSpacingBoost} wordScale={wordSpacingScale} />
                </div>
              </div>
            )}
          </div>
        </section>

        <InkPreviewPanel
          svg={preview.svg}
          pages={preview.pages}
          pageIndex={preview.pageIndex}
          onPageIndex={preview.setPageIndex}
          busy={preview.busy}
          error={preview.error}
          paperId={paperId}
          inkHex={colorId === "custom" ? customColor : inkColorHex(colorId)}
          caption="Preview · same look as your downloads"
        />
      </div>

      {setup && (
        <div className="setup-pref-summary panel flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-semibold text-ink">{embedded ? "Looks right? Finish to see your ink" : "That’s everything"}</p>
            <p className="mt-0.5 text-sm text-ink-muted">
              {embedded
                ? "Changes save automatically. Finish setup for a short handwriting reveal, then start writing."
                : "Your choices are saved. Next you can type anything and download it in your handwriting."}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary w-full shrink-0 sm:w-auto"
            disabled={finishing}
            onClick={() => void finishSetup()}
          >
            {finishing ? (
              <>
                <SpinnerIcon /> Preparing…
              </>
            ) : (
              <>
                {embedded ? "Finish setup" : "Save and start writing"} <ArrowRightIcon />
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
