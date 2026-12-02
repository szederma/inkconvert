"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { PAPERS } from "@/lib/ink/types";
import {
  DEFAULT_PREFERENCES,
  parsePreferences,
  type CreatePreferences,
} from "@/lib/ink/preferences";
import { MAX_TEXT_LEN } from "@/lib/ink/job";
import { preferenceInkHex, summarizePreferences } from "@/lib/ink/prefsSummary";
import {
  applyTextEdit,
  initialSegmentSeeds,
  upsertSegmentSeed,
  type SegmentSeed,
} from "@/lib/ink/segmentSeeds";
import { caretAt, indexAt, indexVertical, selectionRects } from "@/lib/ink/layout/caret";
import type { LanguageId } from "@/lib/enrollment/languages";
import { Alert, errorFromResponse, friendlyError } from "@/components/ui/Alert";
import { readDraft, writeDraft } from "@/lib/draft";
import { useInkPreview } from "@/hooks/useInkPreview";
import { useLocalInk } from "@/hooks/useLocalInk";
import { InkPreviewPanel, type PageEditorBinding } from "@/components/InkPreviewPanel";
import { diffTextRange } from "@/lib/ink/layout/typedPaper";

type Hand = { id: string; name: string; status: string; languages: LanguageId[] };
type EditorMode = "text" | "page";
type ExportFormat = "goodnotes" | "pdf";
type PreviewCommit = {
  text: string;
  segmentSeeds: SegmentSeed[];
  lookSeed: number;
};

const LOOK_SEED_KEY = "inkconvert.lookSeed";
const EDITOR_MODE_KEY = "inkconvert.editorMode";

function freshLookSeed(): number {
  return 1 + Math.floor(Math.random() * 1_000_000_000);
}

/** One look per app session: a new tab/reopen gets a fresh shuffle, typing never does. */
function readSessionLookSeed(): number {
  try {
    const raw = sessionStorage.getItem(LOOK_SEED_KEY);
    if (raw) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 1) return Math.floor(n);
    }
    const next = freshLookSeed();
    sessionStorage.setItem(LOOK_SEED_KEY, String(next));
    return next;
  } catch {
    return freshLookSeed();
  }
}

function writeSessionLookSeed(seed: number) {
  try {
    sessionStorage.setItem(LOOK_SEED_KEY, String(seed));
  } catch {
    /* private mode */
  }
}

function readEditorMode(): EditorMode {
  try {
    return localStorage.getItem(EDITOR_MODE_KEY) === "page" ? "page" : "text";
  } catch {
    return "text";
  }
}

/** Storage values are read once per mount; in-app changes go through local overrides. */
function subscribeNever() {
  return () => {};
}

function normalizeEditorText(raw: string): string {
  return raw.normalize("NFC").replace(/\r\n?/g, "\n");
}

const WORD_CHAR = /[\p{L}\p{N}_'’-]/u;

function wordRange(text: string, index: number): [number, number] {
  let a = Math.min(index, text.length);
  let b = a;
  if (!WORD_CHAR.test(text[a] ?? "") && a > 0 && WORD_CHAR.test(text[a - 1] ?? "")) a = b = a - 1;
  if (!WORD_CHAR.test(text[a] ?? "")) return [index, Math.min(text.length, index + 1)];
  while (a > 0 && WORD_CHAR.test(text[a - 1]!)) a--;
  while (b < text.length && WORD_CHAR.test(text[b]!)) b++;
  return [a, b];
}

function paragraphRange(text: string, index: number): [number, number] {
  const a = text.lastIndexOf("\n", Math.max(0, index - 1)) + 1;
  const nl = text.indexOf("\n", index);
  return [index === 0 ? 0 : a, nl === -1 ? text.length : nl];
}

function ModeButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`chip inline-flex items-center justify-center rounded-full border px-3 py-1.5 text-sm transition ${
        active
          ? "border-ink bg-ink text-surface"
          : "border-line bg-white/50 text-ink hover:border-ink-faint"
      }`}
    >
      {children}
    </button>
  );
}

export function CreateEditor({
  hands,
  initialHandId,
  initialText,
  initialPreferences,
}: {
  hands: Hand[];
  initialHandId?: string;
  initialText: string;
  initialPreferences?: CreatePreferences;
}) {
  const prefs0 = parsePreferences(initialPreferences ?? DEFAULT_PREFERENCES);
  // The last draft survives reloads; otherwise the editor starts blank.
  const storedDraft = useSyncExternalStore(subscribeNever, readDraft, () => null);
  const [textOverride, setTextOverride] = useState<string | null>(null);
  const text = textOverride ?? normalizeEditorText(storedDraft ?? initialText);
  // One handwriting profile per account.
  const handId = hands[0]?.id || initialHandId || "";
  const [preferences] = useState<CreatePreferences>(() => ({ ...prefs0, handId }));
  // Session look + saved mode come from browser storage; the server render uses neutral defaults.
  const storedSeed = useSyncExternalStore(subscribeNever, readSessionLookSeed, () => 0);
  const storedMode = useSyncExternalStore(subscribeNever, readEditorMode, () => null);
  const [seedOverride, setSeedOverride] = useState<number | null>(null);
  const [modeOverride, setModeOverride] = useState<EditorMode | null>(null);
  const lookSeed = seedOverride ?? (storedSeed || 1);
  const mode: EditorMode = modeOverride ?? storedMode ?? "text";
  const hydrated = storedSeed !== 0;

  const [seedsOverride, setSeedsOverride] = useState<SegmentSeed[] | null>(null);
  const baseSeeds = useMemo(() => initialSegmentSeeds(text), [text]);
  const segmentSeeds = seedsOverride ?? baseSeeds;
  const setSegmentSeeds = (update: (prev: SegmentSeed[]) => SegmentSeed[]) =>
    setSeedsOverride((prev) => update(prev ?? baseSeeds));
  /** Text-box mode: preview only refreshes when the user commits (keeps long pastes smooth). */
  const [previewCommit, setPreviewCommit] = useState<PreviewCommit | null>(null);
  const [sel, setSel] = useState<{ start: number; end: number; backward: boolean }>({
    start: 0,
    end: 0,
    backward: false,
  });
  const [focused, setFocused] = useState(false);
  /** Page picked with Prev/Next; dropped as soon as the cursor moves. */
  const [pageNav, setPageNav] = useState<{ page: number; caretKey: string } | null>(null);
  const [genBusy, setGenBusy] = useState<ExportFormat | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generateSuccess, setGenerateSuccess] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  /** Bumps to replay ink reveal on the preview. */
  const [inkReveal, setInkReveal] = useState(0);
  /** Bumped on Clear so preview cannot resurrect prior ink. */
  const [previewReset, setPreviewReset] = useState(0);
  /** hero = first convert; patch = new typed→ink; morph = reshuffle ink→ink (no typed). */
  const [revealMode, setRevealMode] = useState<"hero" | "patch" | "morph">("hero");
  /** Previous committed text — used to animate only the changed span. */
  const [revealBaseText, setRevealBaseText] = useState("");

  const textFieldRef = useRef<HTMLTextAreaElement>(null);
  const pageInputRef = useRef<HTMLTextAreaElement>(null);
  const previewPanelRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef(0);
  const autoCommittedRef = useRef(false);
  const pageRevealArmedRef = useRef(false);

  const inkBase = useMemo(
    () => ({
      handId,
      paperId: preferences.paperId,
      penTool: preferences.penTool,
      penSizeId: preferences.penSizeId,
      penSizeMm: preferences.penSizeMm,
      headingSizeMm: preferences.headingSizeMm,
      colorId: preferences.colorId,
      customColor: preferences.customColor,
      spacingFeel: preferences.spacingFeel,
      wordSpacingScale: preferences.wordSpacingScale,
      letterSpacingBoost: preferences.letterSpacingBoost,
      naturalness: preferences.naturalness,
      useLearnedSpacing: preferences.useLearnedSpacing,
      learnedPen: preferences.learnedPen,
    }),
    [handId, preferences],
  );

  const inkPayload = useMemo(
    () => ({
      ...inkBase,
      text,
      seed: lookSeed,
      segmentSeeds,
    }),
    [inkBase, text, lookSeed, segmentSeeds],
  );

  const previewInkPayload = useMemo(
    () => ({
      ...inkBase,
      text: previewCommit?.text ?? "",
      seed: previewCommit?.lookSeed ?? lookSeed,
      segmentSeeds: previewCommit?.segmentSeeds ?? [],
    }),
    [inkBase, previewCommit, lookSeed],
  );

  const previewStale =
    !previewCommit || previewCommit.text !== text || previewCommit.lookSeed !== lookSeed;

  const ready = Boolean(handId) && hydrated;
  const preview = useInkPreview(previewInkPayload, ready && mode === "text");
  const local = useLocalInk(inkPayload, ready && mode === "page");

  const activeInput = () => (mode === "page" ? pageInputRef.current : textFieldRef.current);

  const syncSelection = useCallback(() => {
    const el = mode === "page" ? pageInputRef.current : textFieldRef.current;
    if (!el) return;
    setSel({
      start: el.selectionStart,
      end: el.selectionEnd,
      backward: el.selectionDirection === "backward",
    });
  }, [mode]);

  function bumpInkReveal(mode: "hero" | "patch" | "morph" = "hero") {
    setRevealMode(mode);
    setInkReveal((n) => n + 1);
  }

  function focusPreviewPanel() {
    const el = previewPanelRef.current;
    if (!el || typeof window === "undefined") return;
    // On narrow screens the preview sits below the editor — bring the bloom into view.
    if (window.matchMedia("(max-width: 899px)").matches) {
      window.requestAnimationFrame(() => {
        el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
  }

  /** First write / big rewrite → hero; small adds & edits → patch so unchanged ink stays put. */
  function classifyReveal(prevText: string, nextText: string): "hero" | "patch" {
    const prev = prevText.normalize("NFC");
    const next = nextText.normalize("NFC");
    if (!prev.trim() || !next.trim()) return "hero";
    if (next.startsWith(prev) || prev.startsWith(next)) return "patch";
    const n = Math.min(prev.length, next.length);
    let shared = 0;
    while (shared < n && prev[shared] === next[shared]) shared++;
    const maxLen = Math.max(prev.length, next.length);
    if (shared / maxLen >= 0.55) return "patch";
    if (maxLen - shared <= Math.max(28, Math.floor(maxLen * 0.35))) return "patch";
    return "hero";
  }

  function commitPreview(
    next: PreviewCommit = { text, segmentSeeds, lookSeed },
    opts: { reveal?: boolean; scroll?: boolean; mode?: "hero" | "patch" | "morph" } = {},
  ) {
    const reveal = opts.reveal !== false;
    const prevText = previewCommit?.text ?? "";
    const mode = opts.mode ?? classifyReveal(prevText, next.text);
    setRevealBaseText(prevText);
    setPreviewCommit(next);
    if (reveal && next.text.trim()) {
      bumpInkReveal(mode);
      if (opts.scroll !== false) focusPreviewPanel();
    }
  }

  // Restore a saved draft into the preview once; typing after that stays offline until See preview.
  useEffect(() => {
    if (!hydrated || autoCommittedRef.current || mode !== "text") return;
    autoCommittedRef.current = true;
    if (text.trim()) commitPreview({ text, segmentSeeds, lookSeed }, { scroll: false, mode: "hero" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Text box grows with content up to a viewport cap, then scrolls (avoids huge DOM height).
  useLayoutEffect(() => {
    const el = textFieldRef.current;
    if (!el || mode !== "text") return;
    const fitHeight = () => {
      const scrollY = window.scrollY;
      el.style.height = "auto";
      const cap = Math.max(192, Math.round(window.innerHeight * 0.55));
      const needed = el.scrollHeight + 2;
      el.style.height = `${Math.min(needed, cap)}px`;
      el.style.overflowY = needed > cap ? "auto" : "hidden";
      // Collapsing to "auto" for a frame can shorten the page and make it jump.
      if (window.scrollY !== scrollY) window.scrollTo({ top: scrollY });
    };
    fitHeight();
    const ro = new ResizeObserver(() => {
      if (el.dataset.fitW !== String(el.clientWidth)) {
        el.dataset.fitW = String(el.clientWidth);
        fitHeight();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, mode]);

  // Keyboard selection changes (shift+arrows, ctrl+A) don't always fire React's onSelect.
  useEffect(() => {
    const onChange = () => {
      if (document.activeElement === activeInput()) syncSelection();
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncSelection, mode]);

  function changeText(raw: string) {
    let next = normalizeEditorText(raw);
    if (next.length > MAX_TEXT_LEN) {
      next = next.slice(0, MAX_TEXT_LEN);
      setTextError(`Text is limited to ${MAX_TEXT_LEN.toLocaleString()} characters.`);
    } else if (textError) {
      setTextError(null);
    }
    const prev = text;
    setSegmentSeeds((runs) => applyTextEdit(runs, prev, next, freshLookSeed()));
    setTextOverride(next);
    writeDraft(next);
    if (generateSuccess) setGenerateSuccess(null);
    // Wiping the input should wipe the preview immediately (no leftover ink).
    if (!next.trim() && (previewCommit?.text.trim() || preview.svg)) {
      wipePreview();
    }
  }

  function wipePreview() {
    const clearedSeeds = initialSegmentSeeds("");
    setSeedsOverride(clearedSeeds);
    preview.clear();
    setRevealMode("hero");
    setRevealBaseText("");
    setPreviewReset((n) => n + 1);
    commitPreview(
      { text: "", segmentSeeds: clearedSeeds, lookSeed },
      { reveal: false, scroll: false },
    );
  }

  function clearText() {
    setTextOverride("");
    writeDraft("");
    wipePreview();
    if (textError) setTextError(null);
    if (generateSuccess) setGenerateSuccess(null);
    (mode === "page" ? pageInputRef.current : textFieldRef.current)?.focus();
  }

  function setEditorMode(next: EditorMode) {
    setModeOverride(next);
    try {
      localStorage.setItem(EDITOR_MODE_KEY, next);
    } catch {
      /* ignore */
    }
    if (next === "text") {
      commitPreview({ text, segmentSeeds, lookSeed });
    } else {
      requestAnimationFrame(() => {
        const el = pageInputRef.current;
        if (!el) return;
        el.focus({ preventScroll: true });
        el.setSelectionRange(el.value.length, el.value.length);
      });
    }
  }

  /** Whole-page look change — ink morphs to a new take; no typed overlay. */
  function shuffleLook() {
    const next = freshLookSeed();
    const nextSeeds = initialSegmentSeeds(text);
    writeSessionLookSeed(next);
    setSeedOverride(next);
    setSeedsOverride(nextSeeds);
    if (mode === "text") {
      commitPreview({ text, segmentSeeds: nextSeeds, lookSeed: next }, { mode: "morph" });
    } else if (text.trim()) {
      bumpInkReveal("morph");
    }
  }

  /** Reshuffle only the highlighted span — smooth ink→ink, no typed flash. */
  function reshuffleSelection() {
    const el = activeInput();
    const start = el ? el.selectionStart : sel.start;
    const end = el ? el.selectionEnd : sel.end;
    if (end <= start) return;
    const nextSeeds = upsertSegmentSeed(segmentSeeds, start, end, freshLookSeed());
    setSeedsOverride(nextSeeds);
    if (mode === "text") {
      commitPreview({ text, segmentSeeds: nextSeeds, lookSeed }, { mode: "morph" });
    } else if (text.trim()) {
      bumpInkReveal("morph");
    }
    el?.focus({ preventScroll: true });
  }

  const hasSelection = sel.end > sel.start;

  // ---- Write-on-page editing ----

  const setPageSelection = (anchor: number, focus: number) => {
    const el = pageInputRef.current;
    if (!el) return;
    const len = el.value.length;
    const a = Math.max(0, Math.min(len, anchor));
    const f = Math.max(0, Math.min(len, focus));
    el.focus({ preventScroll: true });
    el.setSelectionRange(Math.min(a, f), Math.max(a, f), f < a ? "backward" : "forward");
    setSel({ start: Math.min(a, f), end: Math.max(a, f), backward: f < a });
  };

  const caretMap = local.caret;
  const focusIndex = sel.backward ? sel.start : sel.end;
  const caretPos = caretMap ? caretAt(caretMap, focusIndex) : null;
  const caretKey = `${focusIndex}:${text.length}`;
  // The page follows the cursor unless the user flipped pages and hasn't moved it since.
  const writePage = Math.min(
    local.pages - 1,
    pageNav && pageNav.caretKey === caretKey ? pageNav.page : (caretPos?.page ?? 0),
  );
  const writeSvg = useMemo(() => local.renderPage(writePage), [local, writePage]);

  // Page mode: one bloom when handwriting first lands (not on every keystroke).
  useEffect(() => {
    if (mode !== "page") {
      pageRevealArmedRef.current = false;
      return;
    }
    if (local.loading || !writeSvg || pageRevealArmedRef.current) return;
    pageRevealArmedRef.current = true;
    bumpInkReveal("hero");
  }, [mode, local.loading, writeSvg]);

  function onPageKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!caretMap || e.altKey || e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    const backward = el.selectionDirection === "backward";
    const anchor = backward ? el.selectionEnd : el.selectionStart;
    const focus = backward ? el.selectionStart : el.selectionEnd;
    const pos = caretAt(caretMap, focus);
    const rowY = pos.baseY - caretMap.pitch * 0.35;
    let next: number | null = null;

    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      if (e.ctrlKey || e.metaKey) return;
      next = indexVertical(caretMap, focus, e.key === "ArrowUp" ? -1 : 1);
    } else if ((e.key === "Home" || e.key === "End") && !e.ctrlKey && !e.metaKey) {
      next = indexAt(caretMap, pos.page, e.key === "Home" ? -1e9 : 1e9, rowY);
    }
    if (next == null) return;
    e.preventDefault();
    if (e.shiftKey) setPageSelection(anchor, next);
    else setPageSelection(next, next);
  }

  const pageSize = local.paper
    ? { w: local.paper.width, h: local.paper.height }
    : { w: PAPERS[preferences.paperId].width, h: PAPERS[preferences.paperId].height };

  const overlay = useMemo(() => {
    if (!caretMap || !local.paper) return null;
    const rects = hasSelection ? selectionRects(caretMap, sel.start, sel.end) : [];
    const pageRects = rects.filter((r) => r.page === writePage);
    const showCaret = focused && !hasSelection && caretPos && caretPos.page === writePage;
    const showPlaceholder = !text && !focused;
    const caretTop = caretPos ? caretPos.baseY - Math.max(caretPos.h, caretMap.pitch * 0.62) : 0;
    const caretBottom = caretPos ? caretPos.baseY + caretMap.pitch * 0.14 : 0;
    return (
      <>
        {pageRects.map((r, i) => (
          <rect
            key={i}
            x={r.x}
            y={r.y}
            width={Math.max(2, r.w)}
            height={r.h}
            rx={3}
            fill={focused ? "rgba(59,130,246,0.24)" : "rgba(120,120,120,0.18)"}
          />
        ))}
        {showCaret && caretPos && (
          <line
            key={`${focusIndex}-${text.length}`}
            className="ink-caret"
            x1={caretPos.x}
            x2={caretPos.x}
            y1={caretTop}
            y2={caretBottom}
            stroke="#2563eb"
            strokeWidth={2}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {showPlaceholder && (
          <text
            x={caretMap.marginLeft}
            y={caretMap.firstLineY - caretMap.pitch * 0.2}
            fontSize={caretMap.pitch * 0.5}
            fill="rgba(80,70,50,0.45)"
            fontFamily="system-ui, sans-serif"
          >
            Click here and start typing. It appears in your handwriting.
          </text>
        )}
      </>
    );
  }, [caretMap, local.paper, hasSelection, sel.start, sel.end, writePage, focused, caretPos, text, focusIndex]);

  const editorBinding: PageEditorBinding = {
    pageSize,
    overlay,
    followPoint: caretPos && caretPos.page === writePage ? { x: caretPos.x, y: caretPos.baseY } : null,
    onPress: (pt, { shift, clicks }) => {
      if (!caretMap) {
        pageInputRef.current?.focus({ preventScroll: true });
        return;
      }
      const idx = indexAt(caretMap, writePage, pt.x, pt.y);
      const current = text;
      if (clicks >= 3) {
        const [a, b] = paragraphRange(current, idx);
        anchorRef.current = a;
        setPageSelection(a, b);
      } else if (clicks === 2) {
        const [a, b] = wordRange(current, idx);
        anchorRef.current = a;
        setPageSelection(a, b);
      } else if (shift) {
        const el = pageInputRef.current;
        const anchor = el
          ? el.selectionDirection === "backward"
            ? el.selectionEnd
            : el.selectionStart
          : anchorRef.current;
        anchorRef.current = anchor;
        setPageSelection(anchor, idx);
      } else {
        anchorRef.current = idx;
        setPageSelection(idx, idx);
      }
    },
    onDrag: (pt) => {
      if (!caretMap) return;
      setPageSelection(anchorRef.current, indexAt(caretMap, writePage, pt.x, pt.y));
    },
    onRelease: () => pageInputRef.current?.focus({ preventScroll: true }),
    hint: focused
      ? "Typing on the page · drag to select · ctrl+scroll or pinch to zoom"
      : "Click the page to write · ctrl+scroll or pinch to zoom",
  };

  // ---- Export ----

  const [paperSummary, penSummary, ...restSummary] = summarizePreferences(preferences);
  const inkHex = preferenceInkHex(preferences);

  async function generate(format: ExportFormat) {
    setGenerateError(null);
    setGenerateSuccess(null);
    setTextError(null);

    if (!handId) {
      setGenerateError("Choose a handwriting profile first.");
      return;
    }
    if (!text.trim()) {
      setTextError("Enter some text before generating.");
      return;
    }
    const failMessage =
      format === "pdf" ? "Couldn’t create your PDF." : "Couldn’t generate your notebook.";
    setGenBusy(format);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...inkPayload, format }),
      });
      if (!res.ok) {
        throw new Error(await errorFromResponse(res, failMessage));
      }
      const blob = await res.blob();
      if (!blob.size) {
        throw new Error("The download was empty. Please try again.");
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `InkConvert-notes.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Safari needs the URL alive briefly after click.
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setGenerateSuccess(
        format === "pdf"
          ? "Your PDF is downloading. It stays sharp at any zoom, ready to print or share. A copy is in your Library."
          : "Your notebook is downloading. On the iPad, open it and choose GoodNotes. A copy is in your Library.",
      );
    } catch (e) {
      setGenerateError(friendlyError(e, failMessage));
    } finally {
      setGenBusy(null);
    }
  }

  const missing = mode === "page" ? local.missing : preview.missing;

  const shuffleButtons = (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className="btn btn-secondary !py-1.5 text-sm"
        onMouseDown={(e) => e.preventDefault()}
        onClick={shuffleLook}
        title="Write the whole page again with fresh natural variation"
      >
        Shuffle page
      </button>
      <button
        type="button"
        className="btn btn-secondary !py-1.5 text-sm"
        onMouseDown={(e) => e.preventDefault()}
        onClick={reshuffleSelection}
        disabled={!hasSelection}
        title={hasSelection ? "Give only the selected words a fresh look" : "Select some words first"}
      >
        Shuffle selection
      </button>
    </div>
  );

  const styleCard = (
    <div className="rounded-[10px] border border-line bg-white/40 p-4">
      <div className="flex items-center gap-3">
        <span
          className="h-8 w-8 shrink-0 rounded-full border border-line shadow-sm"
          style={{ background: inkHex }}
          title="Ink colour"
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{penSummary}</p>
          <p className="mt-0.5 truncate text-xs text-ink-muted">{[paperSummary, ...restSummary].join(" · ")}</p>
        </div>
        <Link href="/preferences" className="btn btn-secondary shrink-0 !py-1.5 text-sm">
          Change style
        </Link>
      </div>
      <div className="mt-4 space-y-2 border-t border-line pt-4">
        {shuffleButtons}
        <p className="text-xs leading-relaxed text-ink-faint">
          Every letter varies a little, like real writing. Shuffle for another take, or select words to
          shuffle only those.
        </p>
      </div>
    </div>
  );

  const missingBanner =
    missing.length > 0 ? (
      <div
        role="status"
        aria-live="polite"
        className="rounded-[12px] border border-danger/35 border-l-[3px] border-l-danger bg-[#f8eeec] px-4 py-3.5 shadow-[0_1px_0_rgba(28,26,23,0.04)] sm:px-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-6 items-center rounded-full bg-danger px-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-white">
                Missing
              </span>
              <p className="font-semibold tracking-tight text-danger">
                {missing.length} character{missing.length === 1 ? "" : "s"} in your text{" "}
                {missing.length === 1 ? "isn’t" : "aren’t"} in your handwriting yet
              </p>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-danger/90">
              Those spots will look incomplete on the page until you add them. Download a short sheet, write
              only these, then upload.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {missing.slice(0, 40).map((c) => (
                <span
                  key={c}
                  className="inline-flex h-8 min-w-8 items-center justify-center rounded-[8px] border border-danger/35 bg-white px-1.5 text-sm font-semibold text-danger"
                >
                  {c === " " ? "space" : c}
                </span>
              ))}
              {missing.length > 40 && (
                <span className="inline-flex h-8 items-center px-1.5 text-sm font-medium text-danger">
                  +{missing.length - 40} more
                </span>
              )}
            </div>
          </div>
          <Link
            href={`/letters?add=${encodeURIComponent(
              JSON.stringify(missing.filter((c) => c !== " ").slice(0, 80)),
            )}`}
            className="btn shrink-0 self-start border-danger/40 bg-danger text-white hover:bg-[#7a342a]"
          >
            Add missing letters
          </Link>
        </div>
      </div>
    ) : null;

  const modeSwitch = (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Editing view">
        <ModeButton active={mode === "text"} onClick={() => setEditorMode("text")}>
          Text box
        </ModeButton>
        <ModeButton active={mode === "page"} onClick={() => setEditorMode("page")}>
          Type on the page
        </ModeButton>
      </div>
      <p className="text-xs text-ink-faint">
        {mode === "text"
          ? "Type or paste freely, then see it bloom into your handwriting."
          : "Click the page and type straight onto it."}
      </p>
    </div>
  );

  const charCount = text.length;
  const charCountLabel =
    charCount === 0
      ? null
      : `${charCount.toLocaleString()} character${charCount === 1 ? "" : "s"}`;

  const busyLabel = genBusy === "pdf" ? "Creating PDF…" : "Preparing notebook…";

  const seePreviewLabel = preview.busy
    ? "Writing your hand…"
    : revealMode !== "morph" && inkReveal > 0 && preview.busy === false && !previewStale && text.trim()
      ? "Handwriting up to date"
      : previewStale && text.trim()
        ? "See your handwriting"
        : "Handwriting up to date";

  // Typed draft only for text not yet turned into handwriting (never during reshuffle morph).
  const showTypedDraft =
    Boolean(text.trim()) && previewStale && !preview.busy && revealMode !== "morph";
  const hasCommittedInk = Boolean(previewCommit?.text.trim());
  const commitNorm = previewCommit?.text.normalize("NFC") ?? "";
  const textNorm = text.normalize("NFC");
  // Keep settled ink only when new text is a pure append — otherwise typed would sit on top of it.
  const isAppendDraft = Boolean(commitNorm) && textNorm.startsWith(commitNorm);
  const typedRange =
    revealMode === "morph"
      ? undefined
      : showTypedDraft && hasCommittedInk && isAppendDraft
        ? // Always start exactly after committed ink — never paint over it.
          { start: commitNorm.length, end: textNorm.length }
        : !showTypedDraft && revealMode === "patch" && previewCommit?.text
          ? diffTextRange(revealBaseText, previewCommit.text)
          : undefined;

  return (
    <div className="fade-in space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 max-w-xl flex-1 basis-[14rem]">
          <h1 className="font-display text-3xl text-ink sm:text-4xl">Write</h1>
          <p className="mt-1 text-ink-muted">
            Type freely, then watch it become your handwriting — download matches what you see.
          </p>
        </div>
        <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:items-end">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => void generate("pdf")}
              disabled={genBusy !== null || !text.trim()}
              title="Vector PDF on your paper: print, share, or import anywhere"
            >
              {genBusy === "pdf" ? busyLabel : "Download PDF"}
            </button>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => void generate("goodnotes")}
              disabled={genBusy !== null || !text.trim()}
            >
              {genBusy === "goodnotes" ? busyLabel : "Download for GoodNotes"}
            </button>
          </div>
        </div>
      </div>

      {missingBanner}

      {generateError && (
        <Alert tone="error" title="Couldn’t create the file">
          {generateError}
        </Alert>
      )}
      {generateSuccess && (
        <Alert tone="success" title="Done">
          {generateSuccess}{" "}
          <Link href="/library" className="font-semibold underline-offset-2 hover:underline">
            Open Library
          </Link>
        </Alert>
      )}

      {mode === "text" ? (
        <div className="grid items-start gap-5 split:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <section className="panel min-w-0 space-y-5 p-5">
            {modeSwitch}

            <div className="space-y-1.5 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="create-text" className="font-medium text-ink-muted">
                  Your text
                </label>
                {text && (
                  <button
                    type="button"
                    className="text-xs font-medium text-ink-faint hover:text-ink"
                    onClick={clearText}
                  >
                    Clear
                  </button>
                )}
              </div>
              <textarea
                id="create-text"
                ref={textFieldRef}
                rows={8}
                className="field block min-h-[12rem] resize-none text-base font-medium leading-relaxed sm:min-h-[16rem]"
                value={text}
                onChange={(e) => changeText(e.target.value)}
                onSelect={syncSelection}
                placeholder="Start typing or paste your notes…"
                spellCheck
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-ink-faint">
                  {charCountLabel
                    ? `Saved on this device · ${charCountLabel}`
                    : "Saved on this device as you type."}
                </p>
                <button
                  type="button"
                  className={`btn !py-1.5 text-sm ${
                    preview.busy
                      ? "btn-primary opacity-90"
                      : previewStale && text.trim()
                        ? "btn-primary"
                        : "btn-secondary"
                  }`}
                  onClick={() => commitPreview()}
                  disabled={!text.trim() || preview.busy || !previewStale}
                  aria-busy={preview.busy}
                  title={
                    preview.busy
                      ? "Writing your text in your handwriting…"
                      : previewStale && text.trim()
                        ? "Convert your text into your handwriting on the page"
                        : "Handwriting already matches your text"
                  }
                >
                  {preview.busy ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="preview-caption-pulse preview-caption-pulse-on-dark" aria-hidden />
                      {seePreviewLabel}
                    </span>
                  ) : (
                    seePreviewLabel
                  )}
                </button>
              </div>
            </div>
            {textError && (
              <Alert
                tone="error"
                title={text.trim() ? "Text too long" : "Nothing to write yet"}
              >
                {textError}
              </Alert>
            )}

            {styleCard}
          </section>

          <div ref={previewPanelRef} className="min-w-0">
            <InkPreviewPanel
              svg={preview.svg}
              pages={preview.pages}
              pageIndex={preview.pageIndex}
              onPageIndex={preview.setPageIndex}
              busy={preview.busy}
              error={preview.error}
              ghostText={text}
              draft={showTypedDraft}
              typedRange={typedRange}
              keepInk={
                // Need a prior ink snapshot in the panel — first generate must bloom alone.
                Boolean(revealBaseText.trim()) &&
                hasCommittedInk &&
                (!showTypedDraft || isAppendDraft)
              }
              revealKey={inkReveal > 0 ? inkReveal : undefined}
              revealMode={revealMode}
              resetKey={previewReset > 0 ? previewReset : undefined}
              paperId={preferences.paperId}
              inkHex={inkHex}
              caption={
                previewStale && text.trim()
                  ? hasCommittedInk && isAppendDraft
                    ? "New words are typed beside your ink · convert when ready"
                    : "Text changed · see your handwriting again"
                  : previewCommit?.text.trim()
                    ? "Your handwriting · matches the download"
                    : "Your page · waiting for text"
              }
            />
          </div>
        </div>
      ) : (
        <div className="grid items-start gap-5 split:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_320px]">
          <div ref={previewPanelRef} className="relative min-w-0">
            {/* Invisible input that receives typing, IME, paste, undo — the page shows the result. */}
            <textarea
              ref={pageInputRef}
              value={text}
              onChange={(e) => changeText(e.target.value)}
              onSelect={syncSelection}
              onKeyDown={onPageKeyDown}
              onFocus={() => {
                setFocused(true);
                syncSelection();
              }}
              onBlur={() => setFocused(false)}
              wrap="off"
              spellCheck={false}
              autoCapitalize="sentences"
              aria-label="Write on the page"
              className="pointer-events-none absolute left-0 top-0 h-10 w-full resize-none overflow-hidden opacity-0"
              style={{ fontSize: 16 }}
            />
            <InkPreviewPanel
              svg={writeSvg}
              pages={local.pages}
              pageIndex={writePage}
              onPageIndex={(page) => setPageNav({ page, caretKey })}
              busy={local.loading}
              error={local.error ?? textError}
              revealKey={inkReveal || undefined}
              revealMode={revealMode}
              revealVariant="soft"
              paperId={preferences.paperId}
              inkHex={inkHex}
              caption={
                local.loading ? "Loading your handwriting…" : "Typing on the page · matches your download"
              }
              editor={editorBinding}
              toolbar={
                <div className="flex flex-wrap items-center gap-2">
                  {shuffleButtons}
                  <span className="text-xs text-ink-faint">
                    {hasSelection ? `${sel.end - sel.start} characters selected` : "Drag across words to select them"}
                  </span>
                </div>
              }
            />
          </div>

          <aside className="panel min-w-0 space-y-5 self-start p-5">
            {modeSwitch}
            {styleCard}
            {text && (
              <button
                type="button"
                className="text-xs font-medium text-ink-faint hover:text-ink"
                onClick={clearText}
              >
                Clear the page
              </button>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
