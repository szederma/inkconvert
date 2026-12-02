"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LANGUAGE_IDS,
  LANGUAGES,
  coverageStats,
  normalizeLanguageIds,
  type LanguageId,
} from "@/lib/enrollment/languages";
import { errorFromResponse, friendlyError } from "@/components/ui/Alert";
import { Stepper } from "@/components/onboarding/Stepper";
import { UploadPanel, type UploadResult } from "@/components/onboarding/UploadPanel";
import { ResultsStep } from "@/components/onboarding/ResultsStep";
import { SheetIllustration } from "@/components/onboarding/illustrations";
import { WritingTips } from "@/components/onboarding/WritingTips";
import { LettersClient, type LetterSample } from "@/components/LettersClient";
import { PreferencesEditor } from "@/components/PreferencesEditor";
import { SetupSuccess } from "@/components/setup/SetupSuccess";
import type { HandMetrics } from "@/lib/enrollment/handMetrics";
import type { CreatePreferences } from "@/lib/ink/preferences";
import {
  AlertIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  DownloadIcon,
  SpinnerIcon,
} from "@/components/onboarding/icons";

type Hand = {
  id: string;
  name: string;
  status: string;
  coverage: Record<string, number> | null;
  languages?: LanguageId[] | null;
  metrics?: HandMetrics | null;
};

const STEPS = [
  { label: "Languages" },
  { label: "Sheet" },
  { label: "Upload" },
  { label: "Letters" },
  { label: "Style" },
];
const LAST = STEPS.length - 1;
const UPLOAD = 2;
const LETTERS = 3;
const STYLE = 4;

function isSignupDefaultLanguages(langs: LanguageId[]) {
  return langs.length === 1 && langs[0] === "en";
}

function rememberLanguages(handId: string, languages: LanguageId[]) {
  try {
    localStorage.setItem(`inkconvert:languages:${handId}`, languages.join(","));
  } catch {
    /* private mode / quota */
  }
}

function recalledLanguages(handId: string): LanguageId[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(`inkconvert:languages:${handId}`);
    return raw ? normalizeLanguageIds(raw.split(",")) : null;
  } catch {
    return null;
  }
}

/** Rough fill time: three quick repeats per character plus the sentence lines (shown as 5–15 min). */
function fillMinutes(chars: number): number {
  const m = (chars * 3 * 1.5 + 120) / 60;
  return Math.min(15, Math.max(5, Math.round(m / 5) * 5));
}

function StepHeading({ title, lead }: { title: string; lead: string }) {
  return (
    <header className="max-w-2xl">
      <h2
        className="font-display text-[1.5rem] leading-[1.2] text-ink outline-none sm:text-[1.85rem] md:text-3xl"
        tabIndex={-1}
        data-step-heading
      >
        {title}
      </h2>
      <p className="mt-2 text-[0.95rem] leading-relaxed text-ink-muted sm:text-base">{lead}</p>
    </header>
  );
}

function StepFooter({
  onBack,
  children,
  note,
}: {
  onBack?: () => void;
  children: React.ReactNode;
  note?: React.ReactNode;
}) {
  return (
    <div className="step-footer mt-8 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4 sm:gap-y-3">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        {onBack ? (
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onBack}>
            <ArrowLeftIcon /> Back
          </button>
        ) : null}
        {note ? <p className="text-center text-sm text-ink-faint sm:text-left">{note}</p> : null}
      </div>
      <div className="step-footer-actions flex w-full flex-col gap-3 sm:ml-auto sm:w-auto sm:flex-row sm:items-center sm:justify-end">
        {children}
      </div>
    </div>
  );
}

function InlineError({ text }: { text: string }) {
  return (
    <p role="alert" className="mt-4 flex items-start gap-2 text-sm text-danger">
      <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
      {text}
    </p>
  );
}

function finishToStep(finish?: "letters" | "preferences") {
  if (finish === "preferences") return STYLE;
  if (finish === "letters") return LETTERS;
  return null;
}

export function OnboardingClient({
  hand,
  required = false,
  letters,
  preferences,
  initialFinishStage,
  initialStepOverride,
  suggestedLanguages,
}: {
  hand: Hand;
  required?: boolean;
  letters: Record<string, LetterSample[]>;
  preferences: CreatePreferences;
  initialFinishStage?: "letters" | "preferences";
  initialStepOverride?: number;
  /** Preselection for a brand-new profile (from the browser language); saved on Continue. */
  suggestedLanguages?: LanguageId[];
}) {
  const router = useRouter();
  const initialLangs = normalizeLanguageIds(hand.languages ?? ["en"]);
  const initialCoverage = hand.coverage ?? {};
  const hasSamples = Object.values(initialCoverage).some((n) => n > 0);
  const ready0 = hand.status === "ready";

  const derivedStart =
    typeof initialStepOverride === "number"
      ? initialStepOverride
      : (finishToStep(initialFinishStage) ??
        (ready0 ? LETTERS : hasSamples ? UPLOAD : 0));

  const [step, setStep] = useState(() => Math.max(0, Math.min(LAST, derivedStart)));
  const [maxReached, setMaxReached] = useState(() => Math.max(derivedStart, ready0 ? LAST : hasSamples ? UPLOAD : 0));
  const [dir, setDir] = useState<"fwd" | "back">("fwd");
  // Prefer languages already saved on the hand. Browser suggestions only seed a brand-new
  // English-only profile still on the first step — never overwrite a choice the user saved.
  const [langs, setLangs] = useState<LanguageId[]>(() => {
    if (derivedStart > 0 || hasSamples || ready0 || !isSignupDefaultLanguages(initialLangs)) {
      return initialLangs;
    }
    if (suggestedLanguages?.length) return normalizeLanguageIds(suggestedLanguages);
    return initialLangs;
  });
  const [savedLangs, setSavedLangs] = useState<LanguageId[]>(initialLangs);
  const [coverage, setCoverage] = useState<Record<string, number>>(initialCoverage);
  const [status, setStatus] = useState(hand.status);
  const [savingLangs, setSavingLangs] = useState(false);
  const [langError, setLangError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [prevPct, setPrevPct] = useState(0);
  const [progressView, setProgressView] = useState(false);
  const [success, setSuccess] = useState<{
    preferences: CreatePreferences;
    handSvg: string | null;
  } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  const stats = useMemo(() => coverageStats(coverage, langs), [coverage, langs]);
  const minutes = fillMinutes(stats.allTotal);
  const ready = status === "ready";
  const langsDirty = langs.join(",") !== savedLangs.join(",");

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const root = rootRef.current;
    if (!root) return;
    if (root.getBoundingClientRect().top < 0) root.scrollIntoView({ behavior: "smooth", block: "start" });
    root.querySelector<HTMLElement>("[data-step-heading]")?.focus({ preventScroll: true });
  }, [step]);

  // Restore the last confirmed selection when the DB still looks like the signup default
  // (e.g. English-only after Continue, which would otherwise get browser suggestions again).
  useEffect(() => {
    if (!isSignupDefaultLanguages(initialLangs)) return;
    const recalled = recalledLanguages(hand.id);
    if (!recalled) return;
    setLangs(recalled);
    setSavedLangs(recalled);
  }, [hand.id, initialLangs]);

  useEffect(() => {
    const params = new URLSearchParams();
    params.set("hand", hand.id);
    if (required) params.set("required", "1");
    params.set("step", String(step));
    if (step === LETTERS) params.set("finish", "letters");
    if (step === STYLE) params.set("finish", "preferences");
    router.replace(`/onboarding?${params.toString()}`, { scroll: false });
  }, [hand.id, required, router, step]);

  function go(next: number) {
    let clamped = Math.max(0, Math.min(LAST, next));
    if (!ready && clamped > UPLOAD) clamped = UPLOAD;
    setDir(clamped >= step ? "fwd" : "back");
    setStep(clamped);
    setMaxReached((m) => Math.max(m, clamped));
    if (clamped !== UPLOAD) setProgressView(false);
  }

  function toggleLang(id: LanguageId) {
    if (id === "en") return;
    setLangs((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((x) => x !== id);
        return next.length ? next : ["en"];
      }
      return normalizeLanguageIds([...prev, id]);
    });
    setDownloaded(false);
  }

  async function continueFromLanguages() {
    if (!langsDirty) {
      rememberLanguages(hand.id, langs);
      go(1);
      return;
    }
    setSavingLangs(true);
    setLangError(null);
    try {
      const res = await fetch("/api/hand/languages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handId: hand.id, languages: langs }),
      });
      if (!res.ok) {
        setLangError(await errorFromResponse(res, "Couldn’t save your languages."));
        return;
      }
      setSavedLangs(langs);
      rememberLanguages(hand.id, langs);
      go(1);
    } catch (err) {
      setLangError(friendlyError(err, "Couldn’t save your languages."));
    } finally {
      setSavingLangs(false);
    }
  }

  async function downloadSheet() {
    setDownloading(true);
    setDownloadError(null);
    try {
      const res = await fetch(`/api/sheet?langs=${encodeURIComponent(langs.join(","))}`);
      if (!res.ok) {
        setDownloadError(await errorFromResponse(res, "Couldn’t download the character sheet."));
        return;
      }
      const blob = await res.blob();
      if (!blob.size) {
        setDownloadError("The download was empty. Please try again.");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `InkConvert-sheet-${langs.join("-")}.goodnotes`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setDownloaded(true);
    } catch (err) {
      setDownloadError(friendlyError(err, "Couldn’t download the character sheet."));
    } finally {
      setDownloading(false);
    }
  }

  function onUploaded(r: UploadResult) {
    setPrevPct(stats.pctRequired);
    setResult(r);
    setCoverage(r.coverage);
    setStatus(r.status);
    if (r.status === "ready") setMaxReached(LAST);
    // Always show the instant learn/missing/issues summary before moving on.
    setProgressView(true);
    go(UPLOAD);
    router.refresh();
  }

  const sheetName = `InkConvert-sheet-${langs.join("-")}.goodnotes`;
  const stepperMax = ready ? Math.max(maxReached, LAST) : Math.min(maxReached, UPLOAD);

  if (success) {
    return (
      <div
        ref={rootRef}
        className="onboarding-shell setup-success-page mx-auto flex w-full max-w-[52rem] scroll-mt-4 items-center justify-center"
      >
        <SetupSuccess
          preferences={success.preferences}
          handSvg={success.handSvg ?? ""}
          onContinue={() => router.push("/create")}
        />
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className="onboarding-shell mx-auto w-full max-w-[52rem] scroll-mt-4 space-y-5 overflow-x-clip pt-1 sm:space-y-6 sm:pt-2"
    >
      <div className="fade-in">
        <p className="mb-2 text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          Setup · step {step + 1} of {STEPS.length}
        </p>
        <h1 className="font-display text-[1.7rem] leading-[1.15] text-ink sm:text-[2.15rem] md:text-4xl">
          Teach InkConvert your handwriting
        </h1>
        <p className="mt-2 max-w-2xl text-[0.95rem] leading-relaxed text-ink-muted sm:text-base">
          One sheet in GoodNotes, about {minutes} minutes. Progress is saved after every upload.
        </p>
      </div>

      <div className="rounded-[14px] border border-line bg-white/55 px-3.5 py-3 sm:px-5 sm:py-4">
        <Stepper
          steps={STEPS}
          current={step}
          maxReached={stepperMax}
          complete={ready && step === STYLE}
          onSelect={go}
        />
      </div>

      <section
        key={step}
        className={`onboarding-panel rounded-[16px] border border-line bg-white/70 p-4 shadow-[0_1px_0_rgba(28,26,23,0.04)] sm:p-6 md:p-7 ${
          dir === "fwd" ? "step-in-fwd" : "step-in-back"
        }`}
        aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]!.label}`}
      >
        {step === 0 && (
          <>
            <StepHeading
              title="Which languages do you write in?"
              lead="Your sheet adds the accented letters each language needs. English is always included."
            />

            <div className="lang-grid mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
              {LANGUAGE_IDS.map((id) => {
                const lang = LANGUAGES[id];
                const on = langs.includes(id);
                const locked = id === "en";
                return (
                  <button
                    key={id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-disabled={locked || undefined}
                    onClick={() => toggleLang(id)}
                    data-on={on ? "" : undefined}
                    data-locked={locked ? "" : undefined}
                    style={{ ["--lang-delay" as string]: `${LANGUAGE_IDS.indexOf(id) * 36}ms` }}
                    className={`lang-card group flex min-h-[5.25rem] items-start gap-3 rounded-[12px] border px-3.5 py-3.5 text-left touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:min-h-[6rem] sm:px-4 sm:py-4 ${
                      on
                        ? "border-accent bg-white shadow-[0_0_0_1px_var(--accent)]"
                        : "border-line bg-white/40 hover:border-ink-faint hover:bg-white/70"
                    } ${locked ? "cursor-default" : ""}`}
                  >
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-[background-color,border-color] duration-200 ${
                        on ? "border-accent bg-accent text-white" : "border-line bg-white/70"
                      }`}
                    >
                      {on && <CheckIcon className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold text-ink">{lang.label}</span>
                        {locked ? (
                          <span className="shrink-0 text-[0.68rem] font-medium uppercase tracking-[0.08em] text-ink-faint">
                            Always on
                          </span>
                        ) : (
                          <span className="truncate text-sm text-ink-faint">{lang.nativeLabel}</span>
                        )}
                      </span>
                      <span className="mt-1 block truncate text-sm tracking-wide text-ink-muted">
                        {lang.letters.length
                          ? lang.letters.filter((c) => c === c.toLowerCase()).join(" ")
                          : "a–z · A–Z · 0–9"}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              key={`${stats.allTotal}-${minutes}-${stats.requiredTotal}-${langs.join(",")}`}
              className="lang-stats mt-5 grid grid-cols-3 gap-2 sm:mt-6 sm:gap-3"
            >
              {[
                [String(stats.allTotal), "characters"],
                [`~${minutes} min`, "to fill in"],
                [String(Math.ceil(stats.requiredTotal * 0.9)), "to start"],
              ].map(([value, label], i) => (
                <div
                  key={label}
                  className="rounded-[12px] bg-paper-deep/55 px-3 py-3 text-center sm:px-4 sm:py-3.5 sm:text-left"
                  style={{ animationDelay: `${i * 55}ms` }}
                >
                  <p className="font-semibold text-ink">{value}</p>
                  <p className="mt-0.5 text-xs text-ink-muted sm:text-sm">{label}</p>
                </div>
              ))}
            </div>

            {langError && <InlineError text={langError} />}

            <StepFooter>
              <button
                type="button"
                className="btn btn-primary w-full sm:w-auto"
                disabled={savingLangs}
                onClick={() => void continueFromLanguages()}
              >
                {savingLangs ? (
                  <>
                    <SpinnerIcon /> Saving…
                  </>
                ) : (
                  <>
                    Continue <ArrowRightIcon />
                  </>
                )}
              </button>
            </StepFooter>
          </>
        )}

        {step === 1 && (
          <>
            <StepHeading
              title="Download your sheet and fill it in"
              lead={`Open it in GoodNotes on your iPad and write the way you normally write. About ${minutes} minutes.`}
            />
            <div className="mt-6 grid items-start gap-6 sm:mt-7 md:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] md:gap-7 lg:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] lg:gap-8">
              <div className="mx-auto w-full max-w-[10.5rem] md:mx-0 md:max-w-none">
                <SheetIllustration className="w-full drop-shadow-[0_18px_30px_rgba(28,26,23,0.12)]" />
              </div>
              <div className="min-w-0">
                <button
                  type="button"
                  className="btn btn-accent w-full md:w-auto"
                  disabled={downloading}
                  onClick={() => void downloadSheet()}
                >
                  {downloading ? (
                    <>
                      <SpinnerIcon /> Preparing your sheet…
                    </>
                  ) : downloaded ? (
                    <>
                      <DownloadIcon /> Download again
                    </>
                  ) : (
                    <>
                      <DownloadIcon /> Download sheet
                    </>
                  )}
                </button>
                {downloaded ? (
                  <p className="fade-in mt-3 flex items-center gap-2 text-sm text-ok">
                    <span className="pop-in flex h-5 w-5 items-center justify-center rounded-full bg-ok text-white">
                      <CheckIcon className="h-3 w-3" animated />
                    </span>
                    <span className="min-w-0 truncate">Saved {sheetName}</span>
                  </p>
                ) : (
                  <p className="mt-3 text-sm text-ink-faint">
                    GoodNotes file · {langs.map((l) => LANGUAGES[l].label).join(", ")}
                  </p>
                )}
                {downloadError && <InlineError text={downloadError} />}

                <ol className="mt-6 space-y-3">
                  {[
                    "On the iPad, open the file from Files or Downloads.",
                    "Tap Share, choose GoodNotes and import it as a new document.",
                    "On a computer? Send it with AirDrop or iCloud Drive first.",
                  ].map((text, i) => (
                    <li key={i} className="flex gap-3 text-sm leading-relaxed text-ink-muted">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-white/70 text-xs font-semibold text-ink">
                        {i + 1}
                      </span>
                      <span className="pt-0.5">{text}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <h3 className="mt-8 font-display text-xl text-ink sm:mt-10">How to fill it in</h3>
            <WritingTips />
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Use your usual pen and colour. InkConvert picks up the ink colour, tip size and pen type from your
              strokes.
            </p>

            <StepFooter
              onBack={() => go(0)}
              note={
                <a
                  className="text-accent underline-offset-2 hover:underline"
                  href={`/templates/sheets/guide.html?langs=${encodeURIComponent(langs.join(","))}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Printable guide
                </a>
              }
            >
              <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={() => go(UPLOAD)}>
                I’ve filled it in <ArrowRightIcon />
              </button>
            </StepFooter>
          </>
        )}

        {step === UPLOAD && !progressView && (
          <>
            <StepHeading
              title="Upload your filled sheet"
              lead="Export the InkConvert sheet you downloaded (Share → Export → GoodNotes). Other notebooks are rejected, and a PDF won’t work because it has no pen strokes."
            />
            <div className="mt-6 sm:mt-7">
              <UploadPanel handId={hand.id} langs={langs} onDone={onUploaded} />
            </div>
            <StepFooter
              onBack={() => go(1)}
              note={
                hasSamples || result
                  ? `${stats.requiredHave} of ${stats.requiredTotal} letters saved so far`
                  : undefined
              }
            >
              {(ready || result || hasSamples) && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => (ready ? go(LETTERS) : setProgressView(true))}
                >
                  See progress
                </button>
              )}
            </StepFooter>
          </>
        )}

        {step === UPLOAD && progressView && (
          <ResultsStep
            result={result}
            stats={stats}
            prevPct={result ? prevPct : stats.pctRequired}
            ready={ready}
            onUploadMore={() => setProgressView(false)}
            onReviewLetters={ready ? () => go(LETTERS) : undefined}
          />
        )}

        {step === LETTERS && ready && (
          <LettersClient
            handId={hand.id}
            status={status}
            languages={savedLangs}
            letters={letters}
            setup
            embedded
            onSetupContinue={() => go(STYLE)}
            onSetupBack={() => go(UPLOAD)}
          />
        )}

        {step === STYLE && ready && (
          <PreferencesEditor
            hands={[
              {
                id: hand.id,
                name: hand.name,
                status,
                languages: savedLangs,
              },
            ]}
            initialHandId={hand.id}
            initialPreferences={{ ...preferences, handId: hand.id }}
            handStyle={hand.metrics ?? {}}
            setup
            embedded
            onBackToLetters={() => go(LETTERS)}
            onSetupComplete={(payload) => {
              setSuccess(payload);
              rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          />
        )}
      </section>
    </div>
  );
}
