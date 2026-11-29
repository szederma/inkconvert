"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { requiredCharsForLanguages, type LanguageId } from "@/lib/enrollment/languages";
import { CUSTOM_SHEET_MAX_CHARS, sheetGroupsForLanguages } from "@/lib/enrollment/sheetPlan";
import { Alert, errorFromResponse, friendlyError } from "@/components/ui/Alert";
import { SetupTrail } from "@/components/setup/SetupTrail";
import { SetupFinishGuide } from "@/components/setup/SetupFinishGuide";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/onboarding/icons";

export type LetterSample = {
  variant: number;
  /** Path in glyph units (baseline y = 0, one line pitch = 1). */
  d: string;
  box: [number, number, number, number] | null;
};

type Filter = "all" | "added" | "missing";
type Mode = "add" | "replace";
type Feedback = { tone: "success" | "error" | "info" | "warning"; title?: string; text: string };

const COPY_OPTIONS = [2, 3, 5] as const;
const THUMBS_PER_TILE = 3;
const EXTRA_MAX_UNITS = 4;

/** Turn a typed/pasted string into sheet characters (single letters, symbols, or short pairs). */
function parseExtraInput(raw: string): string[] {
  const trimmed = raw.normalize("NFC").trim();
  if (!trimmed) return [];
  const chunks =
    /[\s,]/.test(trimmed) ? trimmed.split(/[\s,]+/).filter(Boolean) : [trimmed];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const chunk of chunks) {
    const c = chunk.normalize("NFC");
    if (!c || c === " " || c.startsWith("__")) continue;
    const units = [...c];
    if (units.length > EXTRA_MAX_UNITS) {
      for (const ch of units) {
        if (!ch || ch === " " || seen.has(ch)) continue;
        seen.add(ch);
        out.push(ch);
      }
      continue;
    }
    if (seen.has(c)) continue;
    seen.add(c);
    out.push(c);
  }
  return out;
}

function Chip({
  active,
  onClick,
  children,
  disabled,
  title,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      disabled={disabled}
      title={title}
      className={`chip inline-flex items-center justify-center rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-40 ${
        active ? "border-ink bg-ink text-surface" : "border-line bg-white/50 text-ink hover:border-ink-faint"
      }`}
    >
      {children}
    </button>
  );
}

/** One handwriting sample, drawn in a shared vertical frame so sizes compare across letters. */
function SampleThumb({ sample }: { sample: LetterSample }) {
  if (!sample.box || !sample.d) {
    return <div className="h-full w-full rounded bg-paper-deep/40" aria-hidden />;
  }
  const [x0, y0, x1, y1] = sample.box;
  const top = Math.min(-1.0, y0 - 0.08);
  const bottom = Math.max(0.5, y1 + 0.08);
  const h = bottom - top;
  const w = Math.max(x1 - x0 + 0.24, h * 0.72);
  const cx = (x0 + x1) / 2;
  const left = cx - w / 2;
  return (
    <svg
      viewBox={`${left} ${top} ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      className="h-full w-full"
      aria-hidden
    >
      <line
        x1={left}
        x2={left + w}
        y1={0}
        y2={0}
        stroke="currentColor"
        strokeOpacity={0.14}
        strokeWidth={0.02}
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={sample.d}
        fill="none"
        stroke="currentColor"
        strokeWidth={0.05}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LettersClient({
  handId,
  status,
  languages,
  letters,
  loadFailed,
  setup = false,
  embedded = false,
  onSetupContinue,
  onSetupBack,
  initialAddChars = [],
}: {
  handId: string;
  status: string;
  languages: LanguageId[];
  letters: Record<string, LetterSample[]>;
  loadFailed?: boolean;
  /** Guided finish after the first upload: review, then continue to Preferences. */
  setup?: boolean;
  /** Embedded inside onboarding rather than rendered as its own page. */
  embedded?: boolean;
  onSetupContinue?: () => void;
  onSetupBack?: () => void;
  /** From Write page “Add missing letters” — pre-add/select these characters. */
  initialAddChars?: string[];
}) {
  const router = useRouter();
  const boot = useMemo(() => {
    const wanted = initialAddChars
      .map((c) => c.normalize("NFC"))
      .filter((c) => c && c !== " " && !c.startsWith("__"));
    if (!wanted.length) return { extras: [] as string[], selected: [] as string[] };
    const known = new Set(
      sheetGroupsForLanguages(languages).flatMap((g) => g.chars.map((c) => c.normalize("NFC"))),
    );
    return {
      extras: wanted.filter((c) => !known.has(c)),
      selected: wanted,
    };
  }, [initialAddChars, languages]);

  const [filter, setFilter] = useState<Filter>(() =>
    boot.selected.length ? "all" : embedded ? "added" : "all",
  );
  const [selected, setSelected] = useState<Set<string>>(() => new Set(boot.selected));
  const [anchor, setAnchor] = useState<string | null>(null);
  const [copies, setCopies] = useState<number>(3);
  const [mode, setMode] = useState<Mode>(embedded ? "replace" : "add");
  const [busy, setBusy] = useState<"sheet" | "upload" | "remove" | "removeAll" | null>(null);
  /** null | "selected" | "all" — second tap confirms the delete. */
  const [confirmDelete, setConfirmDelete] = useState<"selected" | "all" | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  /** Extra characters the user asked to learn (symbols, rare accents, custom pairs). */
  const [extraChars, setExtraChars] = useState<string[]>(() => boot.extras);
  const [extraDraft, setExtraDraft] = useState("");
  const [extraError, setExtraError] = useState<string | null>(null);
  const [addingExtra, setAddingExtra] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const extraInputRef = useRef<HTMLInputElement>(null);
  const bootedAdd = useRef(false);

  const required = useMemo(() => new Set(requiredCharsForLanguages(languages)), [languages]);

  const groups = useMemo(() => {
    const base = sheetGroupsForLanguages(languages).map((g) => ({
      id: g.id,
      label: g.label,
      chars: g.chars.map((c) => c.normalize("NFC")),
    }));
    const known = new Set(base.flatMap((g) => g.chars));
    const extras = [
      ...extraChars.map((c) => c.normalize("NFC")),
      ...Object.keys(letters).map((c) => c.normalize("NFC")),
    ].filter((c, i, all) => c && !known.has(c) && all.indexOf(c) === i);
    extras.sort((a, b) => a.localeCompare(b, "en", { sensitivity: "variant" }));
    if (extras.length) base.push({ id: "other", label: "Extra characters", chars: extras });
    return base;
  }, [languages, letters, extraChars]);

  useEffect(() => {
    if (bootedAdd.current || !boot.selected.length) return;
    bootedAdd.current = true;
    const list = boot.selected;
    setFeedback({
      tone: "info",
      title: list.length === 1 ? "Missing character ready" : "Missing characters ready",
      text: `${list.slice(0, 24).join(" ")}${list.length > 24 ? "…" : ""} ${
        list.length === 1 ? "is" : "are"
      } selected. Download a short sheet, write in GoodNotes, then upload here.`,
    });
    const jumpId = boot.extras.length ? "letters-group-other" : undefined;
    window.setTimeout(() => {
      if (jumpId) document.getElementById(jumpId)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);
    // Clean the query without remounting (keeps selection). Keep setup if present.
    const next = setup ? "/letters?setup=1" : "/letters";
    window.history.replaceState(null, "", next);
  }, [boot.extras.length, boot.selected, setup]);

  const count = (c: string) => letters[c]?.length ?? 0;

  const totals = useMemo(() => {
    const all = groups.flatMap((g) => g.chars);
    const added = all.filter((c) => (letters[c]?.length ?? 0) > 0).length;
    const samples = Object.values(letters).reduce((n, list) => n + list.length, 0);
    const missingRequired = [...required].filter((c) => !(letters[c]?.length ?? 0)).length;
    return { all: all.length, added, missing: all.length - added, samples, missingRequired };
  }, [groups, letters, required]);

  const visibleGroups = useMemo(
    () =>
      groups
        .map((g) => ({
          ...g,
          chars: g.chars.filter((c) => {
            const n = letters[c]?.length ?? 0;
            return filter === "all" || (filter === "added" ? n > 0 : n === 0);
          }),
        }))
        .filter((g) => g.chars.length > 0),
    [groups, letters, filter],
  );
  const visibleOrder = useMemo(() => visibleGroups.flatMap((g) => g.chars), [visibleGroups]);

  const selectedList = useMemo(() => {
    const order = groups.flatMap((g) => g.chars);
    return order.filter((c) => selected.has(c));
  }, [groups, selected]);
  const selectedWithSamples = selectedList.filter((c) => count(c) > 0);
  const overLimit = selectedList.length > CUSTOM_SHEET_MAX_CHARS;

  function resetTransient() {
    setFeedback(null);
    setWarnings([]);
    setConfirmDelete(null);
  }

  function onTile(char: string, shift: boolean) {
    setConfirmDelete(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (shift && anchor && anchor !== char) {
        const a = visibleOrder.indexOf(anchor);
        const b = visibleOrder.indexOf(char);
        if (a !== -1 && b !== -1) {
          const on = prev.has(anchor);
          for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
            if (on) next.add(visibleOrder[i]!);
            else next.delete(visibleOrder[i]!);
          }
          return next;
        }
      }
      if (next.has(char)) next.delete(char);
      else next.add(char);
      return next;
    });
    setAnchor(char);
    // In setup review, marking existing letters means “rewrite these”.
    if (embedded && count(char) > 0) setMode("replace");
  }

  function setMany(chars: string[], on: boolean) {
    setConfirmDelete(null);
    setSelected((prev) => {
      const next = new Set(prev);
      for (const c of chars) {
        if (on) next.add(c);
        else next.delete(c);
      }
      return next;
    });
  }

  function jumpToGroup(id: string) {
    document.getElementById(`letters-group-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function selectMissing() {
    resetTransient();
    const missing = groups.flatMap((g) => g.chars).filter((c) => count(c) === 0);
    setSelected(new Set(missing));
    setMode("add");
  }

  function addExtraCharacters() {
    setExtraError(null);
    const parsed = parseExtraInput(extraDraft);
    if (!parsed.length) {
      setExtraError("Type a character, symbol, or short pair (for example é, €, or th).");
      extraInputRef.current?.focus();
      return;
    }
    const known = new Set(groups.flatMap((g) => g.chars));
    const fresh = parsed.filter((c) => !known.has(c));
    const already = parsed.filter((c) => known.has(c));
    if (!fresh.length && already.length) {
      setSelected((prev) => {
        const next = new Set(prev);
        for (const c of already) next.add(c);
        return next;
      });
      setMode(already.some((c) => count(c) > 0) ? (embedded ? "replace" : mode) : "add");
      setFilter("all");
      setExtraDraft("");
      setFeedback({
        tone: "info",
        title: "Already on your list",
        text: `${already.join(" ")} ${already.length === 1 ? "is" : "are"} selected — download a sheet to write ${already.length === 1 ? "it" : "them"}.`,
      });
      return;
    }
    setExtraChars((prev) => {
      const next = [...prev];
      const have = new Set(next);
      for (const c of fresh) {
        if (have.has(c)) continue;
        have.add(c);
        next.push(c);
      }
      return next;
    });
    setSelected((prev) => {
      const next = new Set(prev);
      for (const c of parsed) next.add(c);
      return next;
    });
    setMode("add");
    setFilter("all");
    setExtraDraft("");
    setAddingExtra(false);
    setFeedback({
      tone: "success",
      title: fresh.length === 1 ? "Character added" : "Characters added",
      text: `${fresh.join(" ")} ${fresh.length === 1 ? "is" : "are"} selected. Download a short sheet, write in GoodNotes, then upload — same as any other letter.`,
    });
    window.setTimeout(() => {
      document.getElementById("letters-group-other")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  }

  async function downloadSheet() {
    if (!selectedList.length || overLimit) return;
    resetTransient();
    setBusy("sheet");
    try {
      const res = await fetch("/api/sheet/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chars: selectedList, copies, replace: mode === "replace" }),
      });
      if (!res.ok) {
        setFeedback({
          tone: "error",
          title: "Couldn’t build the sheet",
          text: await errorFromResponse(res, "Couldn’t build that sheet. Please try again."),
        });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `InkConvert-letters-${new Date().toISOString().slice(0, 10)}.goodnotes`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setFeedback({
        tone: "success",
        title: embedded ? "Rewrite sheet ready" : "Sheet downloaded",
        text: embedded
          ? `${selectedList.length} letter${selectedList.length === 1 ? "" : "s"} × ${copies}. Open in GoodNotes, rewrite only those boxes, export as .goodnotes, then upload the rewrite here.`
          : `${selectedList.length} letter${selectedList.length === 1 ? "" : "s"} × ${copies}. Open it in GoodNotes, write in the boxes, export as .goodnotes and upload it here.`,
      });
    } catch (err) {
      setFeedback({ tone: "error", title: "Couldn’t build the sheet", text: friendlyError(err) });
    } finally {
      setBusy(null);
    }
  }

  async function upload(file: File | null) {
    if (!file) return;
    resetTransient();
    const name = file.name.toLowerCase();
    if (/\.(pdf|png|jpe?g)$/.test(name)) {
      setFeedback({
        tone: "error",
        title: "Wrong file type",
        text: "Please upload a .goodnotes file (not a PDF or screenshot).",
      });
      return;
    }
    setBusy("upload");
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("handId", handId);
      fd.set("langs", languages.join(","));
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) {
        const text = await errorFromResponse(res, "Upload failed. Please try again.");
        const notTemplate = /isn.?t an inkconvert character sheet|only the sheet you download/i.test(text);
        setFeedback({
          tone: "error",
          title: notTemplate ? "Not an InkConvert sheet" : "Upload failed",
          text,
        });
        return;
      }
      const data = await res.json().catch(() => ({}));
      const added = Number(data.glyphsAdded ?? 0);
      const replaced: string[] = Array.isArray(data.replacedChars) ? data.replacedChars : [];
      const addedChars: string[] = Array.isArray(data.addedChars) ? data.addedChars.map(String) : [];
      const missingRequired: string[] = Array.isArray(data.stats?.missingRequired)
        ? data.stats.missingRequired.map(String)
        : [];
      const warnList = Array.isArray(data.warnings) ? data.warnings.map(String) : [];
      setWarnings(warnList.slice(0, 4));
      if (added > 0) {
        const rhythm =
          data.metrics?.wordSpacing != null || data.metrics?.letterSpacing != null
            ? " Learned your letter & word spacing from the sentences."
            : "";
        const pen =
          typeof data.penApplied === "string" && data.penApplied
            ? ` Pen set to ${data.penApplied}.`
            : "";
        const learnedBit = addedChars.length
          ? ` Learned: ${addedChars.slice(0, 24).join(" ")}${addedChars.length > 24 ? "…" : ""}.`
          : "";
        const missingBit =
          data.status !== "ready" && missingRequired.length
            ? ` Still missing: ${missingRequired.slice(0, 18).join(" ")}${missingRequired.length > 18 ? "…" : ""}.`
            : "";
        setFeedback({
          tone: "success",
          title: embedded
            ? "Rewrite saved"
            : data.status === "ready"
              ? "Saved. Your handwriting is ready"
              : "Samples saved",
          text: embedded
            ? replaced.length
              ? `Updated ${replaced.length} letter${replaced.length === 1 ? "" : "s"}.${learnedBit}${rhythm}${pen} Keep reviewing, or continue to your style.`
              : `Saved ${added} new samples.${learnedBit}${rhythm}${pen} Keep reviewing, or continue to your style.`
            : replaced.length
              ? `Replaced ${replaced.length} letter${replaced.length === 1 ? "" : "s"} with ${added} new samples.${learnedBit}${missingBit}${rhythm}${pen}`
              : `Added ${added} new samples.${learnedBit}${missingBit}${rhythm}${pen}`,
        });
        setSelected(new Set());
        router.refresh();
      } else {
        const issue = warnList[0];
        setFeedback({
          tone: "warning",
          title: "Nothing new saved",
          text: issue
            ? issue
            : "Write inside the white boxes, export as .goodnotes (not PDF), and upload again.",
        });
      }
    } catch (err) {
      setFeedback({ tone: "error", title: "Upload failed", text: friendlyError(err) });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function deleteSelected() {
    if (!selectedWithSamples.length) return;
    if (confirmDelete !== "selected") {
      setConfirmDelete("selected");
      return;
    }
    setConfirmDelete(null);
    setFeedback(null);
    setBusy("remove");
    try {
      const res = await fetch("/api/hand/letters", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handId, chars: selectedWithSamples }),
      });
      if (!res.ok) {
        setFeedback({
          tone: "error",
          title: "Couldn’t delete samples",
          text: await errorFromResponse(res, "Couldn’t delete those samples. Please try again."),
        });
        return;
      }
      const data = await res.json().catch(() => ({}));
      const n = selectedWithSamples.length;
      setFeedback({
        tone: data.status === "ready" ? "success" : "warning",
        title: `Deleted ${n} letter${n === 1 ? "" : "s"}`,
        text:
          data.status === "ready"
            ? "They’re still selected, so you can download a sheet to write them again."
            : "Your hand needs these letters before you can create notes again. Download a sheet for them below.",
      });
      setMode("add");
      router.refresh();
    } catch (err) {
      setFeedback({ tone: "error", title: "Couldn’t delete samples", text: friendlyError(err) });
    } finally {
      setBusy(null);
    }
  }

  async function deleteAllSamples() {
    if (!totals.samples) return;
    if (confirmDelete !== "all") {
      setConfirmDelete("all");
      return;
    }
    setConfirmDelete(null);
    setFeedback(null);
    setBusy("removeAll");
    try {
      const res = await fetch("/api/hand/letters", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handId, all: true }),
      });
      if (!res.ok) {
        setFeedback({
          tone: "error",
          title: "Couldn’t delete samples",
          text: await errorFromResponse(res, "Couldn’t delete your samples. Please try again."),
        });
        return;
      }
      const data = await res.json().catch(() => ({}));
      setSelected(new Set());
      if ((Number(data.removed ?? totals.samples) > 0) && data.all) {
        router.push(`/onboarding?hand=${encodeURIComponent(handId)}&required=1`);
        router.refresh();
        return;
      }
      setFeedback({
        tone: "warning",
        title: "All samples deleted",
        text: `Removed ${Number(data.removed ?? totals.samples)} samples. Download a sheet and upload again to rebuild your hand.`,
      });
      setMode("add");
      router.refresh();
    } catch (err) {
      setFeedback({ tone: "error", title: "Couldn’t delete samples", text: friendlyError(err) });
    } finally {
      setBusy(null);
    }
  }

  const pct = Math.round((totals.added / Math.max(1, totals.all)) * 100);
  const canContinue = status === "ready";
  const actionWrapClass = embedded
    ? "panel space-y-2.5 p-4"
    : "fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-12px_30px_-22px_rgba(28,26,23,0.5)] backdrop-blur";
  const actionInnerClass = embedded ? "space-y-2.5" : "mx-auto max-w-6xl space-y-2.5 px-4 sm:px-6 md:px-8";

  return (
    <>
      <div className={`fade-in space-y-5 sm:space-y-6 ${embedded ? "setup-embedded-review" : ""} ${embedded ? "" : "pb-[calc(10.5rem+env(safe-area-inset-bottom))] md:pb-[calc(8.5rem+env(safe-area-inset-bottom))]"}`}>
        {setup && !embedded && <SetupTrail current={1} />}
        {!embedded && setup && <SetupFinishGuide current="letters" />}
        <div className="setup-review-header flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-3">
          <div className="min-w-0 max-w-2xl flex-1 sm:basis-[16rem]">
            {!embedded && setup && (
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-ink-faint">Step 2 of 4</p>
            )}
            <h1
              className={`font-display leading-tight text-ink ${embedded ? "text-[1.5rem] sm:text-[1.85rem] md:text-3xl" : "text-3xl sm:text-4xl"}`}
              data-step-heading
              tabIndex={-1}
            >
              {setup ? (embedded ? "Do these letters look like yours?" : "Check your letters") : "Your handwriting"}
            </h1>
            <p className="mt-2 text-[0.95rem] leading-relaxed text-ink-muted sm:text-base">
              {setup
                ? embedded
                  ? "Tap any letter that looks wrong. You’ll rewrite only those, or continue if everything looks right."
                  : "This is every character we learned from your sheet. If one looks off, tap it and download a short sheet to rewrite just that letter."
                : "Every character InkConvert learned from you. Add any extra symbol or accent below, tap to select, then download a short sheet and upload it the same way."}
            </p>
          </div>
          <div className="setup-review-cta flex w-full shrink-0 items-center justify-between gap-3 sm:w-auto sm:flex-col sm:items-end sm:text-right">
            <div className="min-w-0">
              <p className="font-display text-[1.75rem] text-accent tabular-nums sm:text-3xl">{pct}%</p>
              <p className="text-sm text-ink-muted">
                {totals.added} / {totals.all} letters · {totals.samples} samples
              </p>
            </div>
            {setup && !embedded && (
              <Link
                href="/preferences?setup=1"
                aria-disabled={!canContinue || undefined}
                className={`btn btn-primary w-full sm:w-auto ${canContinue ? "" : "pointer-events-none opacity-55"}`}
              >
                Looks good, continue <ArrowRightIcon />
              </Link>
            )}
          </div>
        </div>

        {loadFailed && (
          <Alert tone="error" title="Couldn’t load your samples">
            Refresh the page to try again.
          </Alert>
        )}
        {status !== "ready" && (
          <Alert tone="info" title="Almost there">
            {totals.missingRequired} required letter{totals.missingRequired === 1 ? "" : "s"} still missing
            before you can create notes.{" "}
            <button type="button" className="font-semibold underline" onClick={selectMissing}>
              Select all missing
            </button>
            {" · "}
            <Link href="/onboarding?required=1" className="font-semibold underline">
              Full setup sheet
            </Link>
          </Alert>
        )}

        {embedded && visibleGroups.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">Jump to</span>
            {visibleGroups.map((g) => (
              <button
                key={g.id}
                type="button"
                className="chip inline-flex items-center justify-center rounded-full border border-line bg-white/55 px-3 py-1.5 text-sm text-ink hover:border-ink-faint"
                onClick={() => jumpToGroup(g.id)}
              >
                {g.label}
              </button>
            ))}
          </div>
        )}

        <div className="setup-review-toolbar flex flex-wrap items-center gap-x-5 gap-y-2.5">
          <div className="order-1 flex flex-wrap items-center gap-2" role="group" aria-label="Show">
            <Chip active={filter === "all"} onClick={() => setFilter("all")}>
              All {totals.all}
            </Chip>
            <Chip active={filter === "added"} onClick={() => setFilter("added")}>
              {embedded ? `Learned ${totals.added}` : `Added ${totals.added}`}
            </Chip>
            <Chip active={filter === "missing"} onClick={() => setFilter("missing")}>
              Missing {totals.missing}
            </Chip>
          </div>
          {(totals.missing > 0 || selected.size > 0) && (
            <div className="order-2 flex flex-wrap items-center gap-2" role="group" aria-label="Select">
              {totals.missing > 0 && (
                <Chip active={false} onClick={selectMissing}>
                  {embedded ? "Mark all missing" : "Select all missing"}
                </Chip>
              )}
              {selected.size > 0 && (
                <Chip
                  active={false}
                  onClick={() => {
                    setSelected(new Set());
                    setConfirmDelete(null);
                  }}
                >
                  Clear selection
                </Chip>
              )}
            </div>
          )}
        </div>
        <p className="-mt-2 text-xs text-ink-faint">
          {embedded
            ? "Marked letters become your correction sheet. If two look swapped, mark both."
            : "Tap letters to select them. Hold Shift and tap to select a range."}
        </p>

        <section className="panel space-y-3 p-3.5 sm:p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-ink">Add an extra character</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted sm:text-sm">
                Any symbol, accent, or short pair that isn’t in your languages yet — then write it the same way as
                the others.
              </p>
            </div>
            {!addingExtra && (
              <button
                type="button"
                className="btn btn-secondary shrink-0 self-start"
                onClick={() => {
                  setAddingExtra(true);
                  setExtraError(null);
                  window.setTimeout(() => extraInputRef.current?.focus(), 40);
                }}
              >
                Add character
              </button>
            )}
          </div>
          {addingExtra && (
            <form
              className="flex flex-col gap-2.5 sm:flex-row sm:items-start"
              onSubmit={(e) => {
                e.preventDefault();
                addExtraCharacters();
              }}
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <label htmlFor="extra-char-input" className="sr-only">
                  Character to add
                </label>
                <input
                  id="extra-char-input"
                  ref={extraInputRef}
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={extraDraft}
                  onChange={(e) => {
                    setExtraDraft(e.target.value);
                    if (extraError) setExtraError(null);
                  }}
                  placeholder="é  €  ©  →  or th"
                  className="field w-full text-base"
                  aria-invalid={extraError ? true : undefined}
                  aria-describedby={extraError ? "extra-char-error" : "extra-char-hint"}
                />
                <p id="extra-char-hint" className="text-xs text-ink-faint">
                  One character, or several separated by spaces. Short pairs like th count as one box.
                </p>
                {extraError && (
                  <p id="extra-char-error" role="alert" className="text-sm text-danger">
                    {extraError}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button type="submit" className="btn btn-primary">
                  Add & select
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setAddingExtra(false);
                    setExtraDraft("");
                    setExtraError(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </section>

        {visibleGroups.length === 0 && (
          <div className="panel p-8 text-center text-ink-muted">
            {filter === "missing"
              ? "Nothing missing. Every letter has at least one sample."
              : "No letters here yet."}
          </div>
        )}

        {visibleGroups.map((g) => {
          const allOn = g.chars.every((c) => selected.has(c));
          const have = g.chars.filter((c) => count(c) > 0).length;
          return (
            <section key={g.id} id={`letters-group-${g.id}`} className="panel scroll-mt-24 p-3.5 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg text-ink sm:text-xl">
                  {g.label}
                  <span className="ml-2 font-sans text-sm text-ink-faint">
                    {have}/{g.chars.length}
                  </span>
                </h2>
                <button
                  type="button"
                  className="min-h-10 px-1 text-sm font-medium text-accent hover:underline"
                  onClick={() => setMany(g.chars, !allOn)}
                >
                  {allOn ? "Deselect group" : "Select group"}
                </button>
              </div>
              <ul className="setup-review-grid setup-review-grid-glyphs grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-2.5 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
                {g.chars.map((c) => {
                  const samples = letters[c] ?? [];
                  const on = selected.has(c);
                  const missing = samples.length === 0;
                  const needed = missing && required.has(c);
                  const isPair = [...c].length > 1;
                  return (
                    <li key={c}>
                      <button
                        type="button"
                        aria-pressed={on}
                        aria-label={`${c}: ${missing ? "not added yet" : `${samples.length} sample${samples.length === 1 ? "" : "s"}`}`}
                        onClick={(e) => onTile(c, e.shiftKey)}
                        className={`group relative flex min-h-[5.25rem] w-full flex-col rounded-[10px] border p-2 text-left transition touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.99] sm:min-h-[5.75rem] md:p-2.5 ${
                          on
                            ? "border-accent bg-accent-soft/60 shadow-[0_0_0_1px_var(--color-accent)]"
                            : needed
                              ? "border-danger/40 border-dashed bg-[#f8eeec]/90 hover:border-danger/60"
                              : missing
                                ? "border-danger/30 border-dashed bg-[#f8eeec]/55 hover:border-danger/50"
                                : "border-line bg-white/60 hover:border-ink-faint"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`font-semibold leading-none ${
                              missing && !on ? "text-danger" : "text-ink"
                            } ${isPair ? "text-[0.85rem] sm:text-[0.95rem]" : "text-[0.95rem] sm:text-base"}`}
                          >
                            {c}
                          </span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none sm:text-[11px] ${
                              needed
                                ? "bg-danger text-white"
                                : missing
                                  ? "bg-[#f0e0dc] text-danger"
                                  : "bg-white/80 text-ink-muted"
                            }`}
                          >
                            {needed ? "Needed" : missing ? "Missing" : `×${samples.length}`}
                          </span>
                        </div>
                        <div className="mt-1.5 flex h-12 flex-1 items-stretch gap-0.5 text-ink sm:h-14 md:h-16">
                          {missing ? (
                            <div
                              className={`flex w-full items-center justify-center ${
                                needed ? "text-danger/40" : "text-danger/30"
                              } ${isPair ? "text-lg sm:text-xl" : "text-2xl sm:text-3xl"}`}
                            >
                              {c}
                            </div>
                          ) : (
                            samples.slice(0, THUMBS_PER_TILE).map((s) => (
                              <div key={s.variant} className="min-w-0 flex-1">
                                <SampleThumb sample={s} />
                              </div>
                            ))
                          )}
                        </div>
                        <span
                          className={`absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border text-[11px] transition ${
                            on
                              ? "border-accent bg-accent text-white"
                              : "border-line bg-surface text-transparent opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
                          }`}
                          aria-hidden
                        >
                          ✓
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

        {!embedded && totals.samples > 0 && (
          <section className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-ink">Start over</h2>
              <p className="mt-0.5 text-sm text-ink-muted">
                Deletes all {totals.samples} samples so you can set up your handwriting from scratch.
              </p>
            </div>
            <button
              type="button"
              className={`btn shrink-0 ${
                confirmDelete === "all"
                  ? "btn-primary !bg-danger"
                  : "btn-secondary text-ink-muted hover:!border-danger hover:!text-danger"
              }`}
              disabled={busy !== null}
              onClick={() => void deleteAllSamples()}
              onBlur={() => {
                if (confirmDelete === "all") setConfirmDelete(null);
              }}
            >
              {busy === "removeAll"
                ? "Deleting…"
                : confirmDelete === "all"
                  ? "Tap again to delete everything"
                  : "Delete all samples"}
            </button>
          </section>
        )}
      </div>

      <div className={actionWrapClass}>
        <div className={actionInnerClass}>
          {feedback && (
            <Alert tone={feedback.tone} title={feedback.title}>
              {feedback.text}
            </Alert>
          )}
          {warnings.map((w) => (
            <Alert key={w} tone="warning">
              {w}
            </Alert>
          ))}

          <div className="setup-review-actions-main flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
            <div className="setup-review-actions-copy min-w-0 lg:max-w-[40%] lg:flex-1">
              <p className="text-sm font-semibold text-ink">
                {selectedList.length
                  ? embedded
                    ? `${selectedList.length} marked for rewrite`
                    : `${selectedList.length} selected${
                        selectedWithSamples.length ? ` · ${selectedWithSamples.length} already added` : ""
                      }`
                  : embedded
                    ? "No letters marked. You’re ready to continue"
                    : "Select letters to add or redo them"}
              </p>
              <p className="truncate text-xs text-ink-muted">
                {overLimit
                  ? `Up to ${CUSTOM_SHEET_MAX_CHARS} letters per sheet. Deselect a few.`
                  : selectedList.length
                    ? selectedList.join(" ")
                    : embedded
                      ? "If something looks off later, you can fix letters any time."
                      : "Already filled in a sheet? Upload it here."}
              </p>
              {embedded && selectedList.length > 0 && !overLimit && (
                <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                  Download the sheet, fill in only these boxes in GoodNotes, then upload it. New samples replace
                  the marked letters.
                </p>
              )}
            </div>

            <div className="setup-review-actions-cta flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
              {selectedList.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5" role="group" aria-label="Samples per letter">
                    <span className="text-xs text-ink-muted">Each</span>
                    {COPY_OPTIONS.map((n) => (
                      <Chip key={n} active={copies === n} onClick={() => setCopies(n)}>
                        {n}×
                      </Chip>
                    ))}
                  </div>
                  {!embedded && (
                    <div className="flex items-center gap-1.5" role="group" aria-label="On upload">
                      <span className="text-xs text-ink-muted">New samples</span>
                      <Chip
                        active={mode === "add"}
                        onClick={() => setMode("add")}
                        title="Keep current samples and add the new ones (more variety)"
                      >
                        Add
                      </Chip>
                      <Chip
                        active={mode === "replace"}
                        onClick={() => setMode("replace")}
                        disabled={!selectedWithSamples.length}
                        title="Rewritten letters replace their current samples"
                      >
                        Replace
                      </Chip>
                    </div>
                  )}
                </div>
              )}

              <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-2.5 lg:flex lg:w-auto lg:flex-wrap lg:items-center">
                {!embedded && selectedWithSamples.length > 0 && (
                  <button
                    type="button"
                    className={`btn w-full sm:col-span-2 lg:w-auto ${
                      confirmDelete === "selected" ? "btn-primary !bg-danger" : "btn-secondary"
                    }`}
                    disabled={busy !== null}
                    onClick={() => void deleteSelected()}
                    onBlur={() => {
                      if (confirmDelete === "selected") setConfirmDelete(null);
                    }}
                  >
                    {busy === "remove"
                      ? "Deleting…"
                      : confirmDelete === "selected"
                        ? `Confirm: delete ${selectedWithSamples.length}`
                        : selectedWithSamples.length === 1
                          ? "Delete letter"
                          : `Delete ${selectedWithSamples.length} letters`}
                  </button>
                )}
                {selectedList.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="btn btn-accent w-full lg:w-auto"
                      disabled={overLimit || busy !== null}
                      onClick={() => void downloadSheet()}
                    >
                      {busy === "sheet"
                        ? "Preparing…"
                        : embedded
                          ? `Download rewrite sheet`
                          : "Download sheet"}
                    </button>
                    <label
                      className={`btn btn-secondary w-full cursor-pointer lg:w-auto ${busy ? "pointer-events-none opacity-60" : ""}`}
                    >
                      {busy === "upload" ? "Reading ink…" : embedded ? "Upload rewrite" : "Upload"}
                      <input
                        ref={fileRef}
                        type="file"
                        accept=".goodnotes,application/octet-stream"
                        className="hidden"
                        disabled={busy !== null}
                        onChange={(e) => void upload(e.target.files?.[0] ?? null)}
                      />
                    </label>
                  </>
                )}
                {embedded && canContinue && selectedList.length === 0 && (
                  <>
                    {onSetupBack ? (
                      <button type="button" className="btn btn-secondary w-full lg:w-auto" onClick={onSetupBack}>
                        <ArrowLeftIcon /> Back
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-primary w-full sm:col-span-2 lg:col-auto lg:w-auto"
                      onClick={onSetupContinue}
                    >
                      Continue to style <ArrowRightIcon />
                    </button>
                  </>
                )}
                {!embedded && selectedList.length === 0 && (
                  <label
                    className={`btn btn-secondary w-full cursor-pointer sm:col-span-2 lg:w-auto ${
                      busy ? "pointer-events-none opacity-60" : ""
                    }`}
                  >
                    {busy === "upload" ? "Reading ink…" : "Upload"}
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".goodnotes,application/octet-stream"
                      className="hidden"
                      disabled={busy !== null}
                      onChange={(e) => void upload(e.target.files?.[0] ?? null)}
                    />
                  </label>
                )}
              </div>
            </div>
          </div>

          {embedded && selectedList.length > 0 && canContinue && (
            <p className="text-xs text-ink-faint">
              Or skip fixing for now:{" "}
              <button type="button" className="font-medium text-accent hover:underline" onClick={onSetupContinue}>
                Continue to your style
              </button>
            </p>
          )}
          {!embedded && status === "ready" && !selectedList.length && !feedback && (
            <p className="text-xs text-ink-faint">
              Ready to write?{" "}
              <Link href={setup ? "/preferences?setup=1" : "/create"} className="font-medium text-accent hover:underline">
                {setup ? "Continue to your style" : "Start writing"}
              </Link>
            </p>
          )}
        </div>
      </div>
    </>
  );
}
