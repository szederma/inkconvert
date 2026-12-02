"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Alert } from "@/components/ui/Alert";
import { PaperTypedLayer } from "@/components/PaperTypedLayer";
import { renderBlankPaperSvg } from "@/lib/ink/layout/blankPaperSvg";
import { DEFAULT_PAPER, PAPERS, type PaperId } from "@/lib/ink/types";

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const ZOOM_STEP = 1.2;
const PAGE_ASPECT = 210 / 297;
const TAP_SLOP = 8;

type Pt = { x: number; y: number };

/** Turns the preview into an editable page (write-on-page mode). Points are in page canvas units. */
export interface PageEditorBinding {
  pageSize: { w: number; h: number };
  /** SVG children drawn over the page in page canvas units (caret, selection). */
  overlay?: React.ReactNode;
  /** Kept in view while zoomed (usually the caret). */
  followPoint?: Pt | null;
  onPress: (pt: Pt, mods: { shift: boolean; clicks: number }) => void;
  onDrag: (pt: Pt) => void;
  onRelease: () => void;
  hint?: string;
}

function readDpr() {
  return window.devicePixelRatio || 1;
}

/** Fires on browser zoom / moving the window to another display. */
function subscribeDpr(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function Icon({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n));
}

/** Longer pages need a slower write-on so the bloom still reads as letters forming. */
function bloomDurationMs(text: string, pageCount: number, patch: boolean) {
  const len = text.normalize("NFC").trim().length;
  const base = patch ? 980 : 1200;
  const perChar = patch ? 2.4 : 3.8;
  const pageBonus = Math.max(0, pageCount - 1) * 420;
  return Math.round(Math.min(3400, Math.max(base, base + len * perChar * 0.45 + pageBonus)));
}

type ConvertPhase = {
  title: string;
  detail: string;
  /** 0–100 visual progress while waiting / writing. */
  progress: number;
};

function convertPhaseCopy(opts: {
  busy: boolean;
  converting: boolean;
  dissolving: boolean;
  morphing: boolean;
  patching: boolean;
  done: boolean;
  charCount: number;
}): ConvertPhase | null {
  const { busy, converting, dissolving, morphing, patching, done, charCount } = opts;
  if (done) {
    return {
      title: morphing ? "Fresh take ready" : patching ? "New ink in place" : "Your handwriting is ready",
      detail: "What you see matches the download",
      progress: 100,
    };
  }
  if (dissolving) {
    return {
      title: morphing ? "Settling the new take" : patching ? "Placing the new letters" : "Ink appearing on the page",
      detail: "Watch your handwriting bloom into place",
      progress: 88,
    };
  }
  if (busy || converting) {
    if (morphing) {
      return {
        title: busy ? "Refreshing your hand" : "Redrawing the page",
        detail: "Same words · a new natural variation",
        progress: busy ? 38 : 62,
      };
    }
    if (patching) {
      return {
        title: busy ? "Updating changed words" : "Writing only what’s new",
        detail: "Earlier ink stays put",
        progress: busy ? 42 : 68,
      };
    }
    const heft =
      charCount > 900 ? "Longer text takes a moment" : charCount > 280 ? "Shaping each letter in your hand" : "Matching your pen and spacing";
    return {
      title: busy ? "Preparing your handwriting" : "Laying ink on the page",
      detail: heft,
      progress: busy ? (charCount > 500 ? 28 : 36) : 64,
    };
  }
  return null;
}

function dist(a: Pt, b: Pt) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function midpoint(a: Pt, b: Pt): Pt {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function InkPreviewPanel({
  svg,
  pages,
  pageIndex,
  onPageIndex,
  busy,
  error,
  caption = "Live preview",
  editor,
  toolbar,
  ghostText = "",
  draft = false,
  typedRange,
  keepInk = false,
  revealKey,
  revealMode = "hero",
  revealVariant = "hero",
  resetKey,
  paperId = DEFAULT_PAPER,
  inkHex = "#2a2722",
}: {
  svg: string;
  pages: number;
  pageIndex: number;
  onPageIndex: (n: number) => void;
  busy: boolean;
  error: string | null;
  caption?: React.ReactNode;
  editor?: PageEditorBinding;
  /** Extra controls shown above the page. */
  toolbar?: React.ReactNode;
  /** Typed text shown on the paper template until handwriting blooms. */
  ghostText?: string;
  /** Show live typed draft on the paper before convert. */
  draft?: boolean;
  /** Only render / animate this character range inside ghostText. */
  typedRange?: { start: number; end: number };
  /** Keep settled handwriting visible while new typed text appears beside it. */
  keepInk?: boolean;
  /** Bump to replay the handwriting reveal when a new preview is ready. */
  revealKey?: number | string;
  /** `hero` = full convert; `patch` = new typed→ink; `morph` = reshuffle ink→ink (no typed). */
  revealMode?: "hero" | "patch" | "morph";
  /** `hero` = landing-page convert; `soft` = gentle bloom for live page editing. */
  revealVariant?: "hero" | "soft";
  /** Bump when the input is cleared so leftover ink / reveal state cannot stick. */
  resetKey?: number | string;
  paperId?: PaperId;
  inkHex?: string;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Pt>({ x: 0, y: 0 });
  const [revealPlay, setRevealPlay] = useState(false);
  const [revealEpoch, setRevealEpoch] = useState(0);
  const [statusTone, setStatusTone] = useState<"converting" | "done" | null>(null);
  /** Last fully settled ink — stays put during patch updates. */
  const [stableSvg, setStableSvg] = useState("");
  const [patchIncoming, setPatchIncoming] = useState("");
  /** Active write-on length — scales with how much ink is arriving. */
  const [bloomMs, setBloomMs] = useState(1280);
  const pendingRevealRef = useRef<number | string | null>(null);
  const playedRevealRef = useRef<number | string | null>(null);
  const revealModeRef = useRef(revealMode);
  const stableSvgRef = useRef("");
  const ghostTextRef = useRef(ghostText);
  const pagesRef = useRef(pages);
  const reduceMotion = useSyncExternalStore(
    (onStoreChange) => {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener("change", onStoreChange);
      return () => mq.removeEventListener("change", onStoreChange);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );

  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  const editorRef = useRef(editor);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const pinchRef = useRef<{
    pointers: Map<number, Pt>;
    startDist: number;
    startZoom: number;
    startPan: Pt;
    startMid: Pt;
  } | null>(null);

  /** Mouse text selection in editor mode. */
  const selectRef = useRef<number | null>(null);
  /** Finger tap detection in editor mode. */
  const tapRef = useRef<{ pointerId: number; x: number; y: number; moved: boolean } | null>(null);

  const lastTapRef = useRef(0);

  // Fitted page size at zoom = 1 (full page visible with padding).
  const fit = useMemo(() => {
    if (viewport.w <= 0 || viewport.h <= 0) {
      return { w: 280, h: 280 / PAGE_ASPECT };
    }
    const pad = 24;
    const availW = Math.max(40, viewport.w - pad);
    const availH = Math.max(40, viewport.h - pad);
    if (availW / availH > PAGE_ASPECT) {
      const h = availH;
      return { w: h * PAGE_ASPECT, h };
    }
    const w = availW;
    return { w, h: w / PAGE_ASPECT };
  }, [viewport.h, viewport.w]);

  // Layout size grows with zoom so the SVG re-rasters at screen resolution (no bitmap upscale).
  const pageW = fit.w * zoom;
  const pageH = fit.h * zoom;

  const blankSvg = useMemo(() => renderBlankPaperSvg(PAPERS[paperId] ?? PAPERS[DEFAULT_PAPER]), [paperId]);
  const paperGeo = PAPERS[paperId] ?? PAPERS[DEFAULT_PAPER];

  // Keep hairline ink/ruling visible on small or low-DPI screens (values in SVG user units).
  const viewBoxW = useMemo(() => {
    const source = svg || blankSvg;
    const m = /viewBox="[\d.\-]+ [\d.\-]+ ([\d.]+)/.exec(source);
    return m ? Number(m[1]) || paperGeo.width : paperGeo.width;
  }, [svg, blankSvg, paperGeo.width]);
  const dpr = useSyncExternalStore(subscribeDpr, readDpr, () => 1);
  const unitsPerPx = viewBoxW > 0 && pageW > 0 ? viewBoxW / pageW : 0;
  const strokeVars = {
    "--ink-min": unitsPerPx ? (Math.max(0.75, 1.3 / dpr) * unitsPerPx).toFixed(4) : "0",
    "--rule-min": unitsPerPx ? (Math.max(0.5, 1 / dpr) * unitsPerPx).toFixed(4) : "0",
  } as React.CSSProperties;

  const clampPan = useCallback(
    (x: number, y: number, z = zoom) => {
      const pw = fit.w * z;
      const ph = fit.h * z;
      const maxX = Math.max(0, (pw - viewport.w) / 2 + 12);
      const maxY = Math.max(0, (ph - viewport.h) / 2 + 12);
      return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
    },
    [fit.h, fit.w, viewport.h, viewport.w, zoom],
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (!cr) return;
      setViewport({ w: cr.width, h: cr.height });
    });
    ro.observe(el);
    setViewport({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    revealModeRef.current = revealMode;
  }, [revealMode]);

  useEffect(() => {
    ghostTextRef.current = ghostText;
  }, [ghostText]);

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  useEffect(() => {
    stableSvgRef.current = stableSvg;
  }, [stableSvg]);

  // Explicit clear (empty input) — wipe every leftover ink layer / reveal queue.
  useEffect(() => {
    if (resetKey === undefined || resetKey === null || resetKey === "") return;
    setStableSvg("");
    setPatchIncoming("");
    setRevealPlay(false);
    setStatusTone(null);
    setRevealEpoch((n) => n + 1);
    pendingRevealRef.current = null;
    playedRevealRef.current = null;
    stableSvgRef.current = "";
  }, [resetKey]);

  // Keep a settled ink snapshot only after a reveal finishes.
  // Promoting stable mid-bloom makes the underlay show full ink and hides the first-write animation.
  useEffect(() => {
    if (!svg) {
      pendingRevealRef.current = null;
      setStableSvg((prev) => (prev ? "" : prev));
      setPatchIncoming((prev) => (prev ? "" : prev));
      setRevealPlay((prev) => (prev ? false : prev));
      setStatusTone((prev) => (prev != null ? null : prev));
      return;
    }
    if (busy) return;
    if (statusTone === "converting" || statusTone === "done") return;
    if (revealPlay || patchIncoming) return;
    if (pendingRevealRef.current != null) return;
    setStableSvg((prev) => (prev === svg ? prev : svg));
  }, [svg, busy, statusTone, patchIncoming, revealPlay]);

  // Queue a reveal whenever the parent bumps revealKey (commit / shuffle).
  useEffect(() => {
    if (revealKey === undefined || revealKey === null || revealKey === "") return;
    if (playedRevealRef.current === revealKey) return;
    pendingRevealRef.current = revealKey;
    setRevealPlay(false);
    setPatchIncoming("");
    setStatusTone("converting");
  }, [revealKey]);

  useEffect(() => {
    if (busy) {
      if (pendingRevealRef.current != null) setStatusTone("converting");
      return;
    }
    const pending = pendingRevealRef.current;
    if (pending == null || !svg || playedRevealRef.current === pending) return;

    const mode = revealModeRef.current;
    const hasStable =
      Boolean(stableSvgRef.current) && (mode === "patch" || mode === "morph");
    const nextBloom = reduceMotion
      ? 80
      : bloomDurationMs(ghostTextRef.current, pagesRef.current, hasStable);
    const bloom = Math.max(nextBloom, hasStable ? 1100 : 1400);

    // Keep pending until play actually starts — if this effect is cleaned up early
    // (common with large SVG commits), the next run can still start the reveal.
    setRevealEpoch((n) => n + 1);
    setRevealPlay(false);
    setBloomMs(bloom);
    setPatchIncoming(hasStable ? svg : "");
    setStatusTone("converting");

    let cancelled = false;
    let started = false;
    let raf1 = 0;
    let raf2 = 0;
    let startTimer = 0;
    let doneTimer = 0;
    let settleTimer = 0;

    const start = () => {
      if (cancelled || started) return;
      started = true;
      window.clearTimeout(startTimer);
      playedRevealRef.current = pending;
      pendingRevealRef.current = null;
      setRevealPlay(true);
      setStatusTone("done");
      const hold = reduceMotion ? 40 : bloom;
      settleTimer = window.setTimeout(() => {
        if (cancelled) return;
        setStableSvg(svg);
        setPatchIncoming("");
      }, hold);
      doneTimer = window.setTimeout(() => {
        if (!cancelled) setStatusTone(null);
      }, hold + (hasStable ? 240 : 560));
    };

    // Mount veiled ink first, then kick reveal. Timeout fallback covers heavy SVG parse
    // where rAFs can be delayed or coalesced.
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(start);
    });
    startTimer = window.setTimeout(start, 64);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      window.clearTimeout(startTimer);
      window.clearTimeout(doneTimer);
      window.clearTimeout(settleTimer);
    };
  }, [busy, svg, reduceMotion]);

  // Read-only preview resets the view per page; while writing, the view follows the caret instead.
  const editing = Boolean(editor);
  const [viewPage, setViewPage] = useState(pageIndex);
  if (viewPage !== pageIndex) {
    setViewPage(pageIndex);
    if (!editing) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  }

  // Resizing the panel can leave the old pan out of range; show it clamped.
  const shownPan = clampPan(pan.x, pan.y);

  useLayoutEffect(() => {
    zoomRef.current = zoom;
    panRef.current = shownPan;
    editorRef.current = editor;
  });

  const follow = editor?.followPoint;
  const pageSizeW = editor?.pageSize.w ?? 1;
  const pageSizeH = editor?.pageSize.h ?? 1;
  useEffect(() => {
    if (!follow || zoom <= 1.001 || viewport.w <= 0) return;
    const margin = 56;
    const p = panRef.current;
    const sx = p.x + (follow.x / pageSizeW - 0.5) * pageW;
    const sy = p.y + (follow.y / pageSizeH - 0.5) * pageH;
    const halfW = viewport.w / 2 - margin;
    const halfH = viewport.h / 2 - margin;
    let nx = p.x;
    let ny = p.y;
    if (sx > halfW) nx -= sx - halfW;
    if (sx < -halfW) nx += -halfW - sx;
    if (sy > halfH) ny -= sy - halfH;
    if (sy < -halfH) ny += -halfH - sy;
    if (nx !== p.x || ny !== p.y) setPan(clampPan(nx, ny));
  }, [follow, zoom, pageW, pageH, pageSizeW, pageSizeH, viewport.w, viewport.h, clampPan]);

  const setZoomAround = useCallback(
    (nextZoom: number, originX?: number, originY?: number) => {
      const prevZ = zoomRef.current;
      const prevPan = panRef.current;
      const z = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
      if (z <= 1.001) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
        return;
      }
      const el = viewportRef.current;
      const cx = originX ?? (el ? el.clientWidth / 2 : 0);
      const cy = originY ?? (el ? el.clientHeight / 2 : 0);
      const midX = (el?.clientWidth ?? 0) / 2;
      const midY = (el?.clientHeight ?? 0) / 2;
      const ratio = z / Math.max(0.001, prevZ);
      const nx = (prevPan.x - (cx - midX)) * ratio + (cx - midX);
      const ny = (prevPan.y - (cy - midY)) * ratio + (cy - midY);
      setZoom(z);
      setPan(clampPan(nx, ny, z));
    },
    [clampPan],
  );

  // Preview: wheel zooms. Writing: wheel scrolls, ctrl/pinch-wheel zooms (word-processor convention).
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (editorRef.current && !e.ctrlKey && !e.metaKey) {
        const dx = e.shiftKey ? e.deltaY : e.deltaX;
        const dy = e.shiftKey ? 0 : e.deltaY;
        const p = panRef.current;
        setPan(clampPan(p.x - dx, p.y - dy, zoomRef.current));
        return;
      }
      const rect = el.getBoundingClientRect();
      const ox = e.clientX - rect.left;
      const oy = e.clientY - rect.top;
      // Smooth trackpad pinches often come as ctrl+wheel.
      const intensity = e.ctrlKey ? 0.015 : 0.0022;
      const factor = Math.exp(-e.deltaY * intensity);
      setZoomAround(zoomRef.current * factor, ox, oy);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setZoomAround, clampPan]);

  const localPoint = (e: React.PointerEvent | PointerEvent): Pt => {
    const el = viewportRef.current!;
    const rect = el.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const pagePoint = (clientX: number, clientY: number): Pt | null => {
    const ed = editorRef.current;
    const el = pageRef.current;
    if (!ed || !el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * ed.pageSize.w,
      y: ((clientY - rect.top) / rect.height) * ed.pageSize.h,
    };
  };

  const startPanDrag = (e: React.PointerEvent) => {
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: panRef.current.x,
      originY: panRef.current.y,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!svg && !editor) return;
    const el = e.currentTarget;
    const ed = editorRef.current;

    if (ed && e.pointerType === "mouse") {
      el.setPointerCapture(e.pointerId);
      if (e.button === 0) {
        e.preventDefault();
        const pt = pagePoint(e.clientX, e.clientY);
        if (pt) ed.onPress(pt, { shift: e.shiftKey, clicks: e.detail || 1 });
        selectRef.current = e.pointerId;
      } else if (e.button === 1 && zoomRef.current > 1.001) {
        e.preventDefault();
        startPanDrag(e);
      }
      return;
    }

    el.setPointerCapture(e.pointerId);
    const pt = localPoint(e);
    if (ed) tapRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false };

    // Multi-touch pinch
    if (!pinchRef.current) {
      pinchRef.current = {
        pointers: new Map([[e.pointerId, pt]]),
        startDist: 0,
        startZoom: zoomRef.current,
        startPan: { ...panRef.current },
        startMid: pt,
      };
    } else {
      pinchRef.current.pointers.set(e.pointerId, pt);
    }

    const pointers = pinchRef.current.pointers;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchRef.current.startDist = Math.max(1, dist(a!, b!));
      pinchRef.current.startZoom = zoomRef.current;
      pinchRef.current.startPan = { ...panRef.current };
      pinchRef.current.startMid = midpoint(a!, b!);
      dragRef.current = null;
      tapRef.current = null;
      return;
    }

    // Single pointer: pan when zoomed, or arm double-tap.
    if (zoomRef.current > 1.001) startPanDrag(e);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (selectRef.current === e.pointerId) {
      const pt = pagePoint(e.clientX, e.clientY);
      if (pt) editorRef.current?.onDrag(pt);
      return;
    }
    const tap = tapRef.current;
    if (tap && tap.pointerId === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP_SLOP) {
      tap.moved = true;
    }

    const pinch = pinchRef.current;
    if (pinch?.pointers.has(e.pointerId)) {
      pinch.pointers.set(e.pointerId, localPoint(e));
      if (pinch.pointers.size >= 2) {
        const [a, b] = [...pinch.pointers.values()];
        const d = Math.max(1, dist(a!, b!));
        const mid = midpoint(a!, b!);
        const z = clamp(pinch.startZoom * (d / pinch.startDist), MIN_ZOOM, MAX_ZOOM);
        const ratio = z / Math.max(0.001, pinch.startZoom);
        const el = viewportRef.current;
        const midX = (el?.clientWidth ?? 0) / 2;
        const midY = (el?.clientHeight ?? 0) / 2;
        // Keep the pinch midpoint stable in viewport space.
        const nx =
          (pinch.startPan.x - (pinch.startMid.x - midX)) * ratio + (mid.x - midX);
        const ny =
          (pinch.startPan.y - (pinch.startMid.y - midY)) * ratio + (mid.y - midY);
        setZoom(z);
        setPan(z <= 1.001 ? { x: 0, y: 0 } : clampPan(nx, ny, z));
        return;
      }
    }

    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    setPan(
      clampPan(drag.originX + (e.clientX - drag.startX), drag.originY + (e.clientY - drag.startY)),
    );
  };

  const endPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (selectRef.current === e.pointerId) {
      selectRef.current = null;
      editorRef.current?.onRelease();
      return;
    }
    if (e.pointerType === "mouse" && editorRef.current) {
      if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
      return;
    }

    const pinch = pinchRef.current;
    const wasSingle = !pinch || pinch.pointers.size <= 1;
    if (pinch) {
      pinch.pointers.delete(e.pointerId);
      if (pinch.pointers.size < 2) {
        pinchRef.current = pinch.pointers.size === 0 ? null : pinch;
        if (pinch.pointers.size === 1) {
          // Resume pan with remaining finger if zoomed.
          const [id, pt] = [...pinch.pointers.entries()][0]!;
          if (zoomRef.current > 1.001) {
            dragRef.current = {
              pointerId: id,
              startX: (viewportRef.current?.getBoundingClientRect().left ?? 0) + pt.x,
              startY: (viewportRef.current?.getBoundingClientRect().top ?? 0) + pt.y,
              originX: panRef.current.x,
              originY: panRef.current.y,
            };
          }
        }
      }
    }
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;

    const tap = tapRef.current;
    const isTap =
      e.type === "pointerup" && tap?.pointerId === e.pointerId && !tap.moved && wasSingle;
    if (tap?.pointerId === e.pointerId) tapRef.current = null;

    // Double-click (mouse) / double-tap (finger) → fit ↔ 2×
    if (pinch && pinch.pointers.size > 0) return;
    const now = performance.now();
    const isDouble =
      e.pointerType === "mouse" ? e.detail === 2 : now - lastTapRef.current < 320;
    if (e.pointerType !== "mouse") lastTapRef.current = now;
    if (!isDouble) {
      // Single finger tap while writing places the cursor.
      if (isTap && editorRef.current) {
        const pt = pagePoint(e.clientX, e.clientY);
        if (pt) {
          editorRef.current.onPress(pt, { shift: false, clicks: 1 });
          editorRef.current.onRelease();
        }
      }
      return;
    }
    if (editorRef.current) {
      // While writing, double-tap selects a word (pinch handles zoom).
      const pp = pagePoint(e.clientX, e.clientY);
      if (pp && isTap) {
        editorRef.current.onPress(pp, { shift: false, clicks: 2 });
        editorRef.current.onRelease();
      }
      return;
    }
    const pt = localPoint(e);
    if (zoomRef.current > 1.05) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } else {
      setZoomAround(2.25, pt.x, pt.y);
    }
  };

  const zoomLabel = `${Math.round(zoom * 100)}%`;
  const canPan = zoom > 1.001;
  const cursorClass = editor
    ? "cursor-text"
    : canPan
      ? "cursor-grab active:cursor-grabbing"
      : "cursor-zoom-in";
  const hint =
    editor?.hint ??
    (canPan ? "Drag to pan · pinch / scroll to zoom" : "Scroll or pinch to zoom · double-tap 2×");
  const magicEnabled = revealKey !== undefined && revealKey !== null && revealKey !== "";
  const morphing = revealMode === "morph";
  const patching = (revealMode === "patch" || morphing) && Boolean(stableSvg);
  const converting = Boolean(
    magicEnabled && (busy || statusTone === "converting") && !revealPlay,
  );
  const dissolving = Boolean(magicEnabled && statusTone === "done" && revealPlay);
  // Typed only for not-yet-generated text — never during reshuffle morph.
  const showDraftTyped =
    draft &&
    !morphing &&
    revealVariant === "hero" &&
    !editor &&
    Boolean(ghostText.trim()) &&
    !dissolving &&
    !(magicEnabled && revealPlay && !patching);
  // Typed stays through patch converts only. First hero generate hides typed so the
  // ink bloom is visible (typed on top would cover the reveal).
  const showConvertTyped =
    !morphing &&
    !editor &&
    revealVariant === "hero" &&
    Boolean(ghostText.trim()) &&
    (converting || dissolving) &&
    revealMode === "patch";
  const typedPhase: "draft" | "hold" | "dissolve" | "hidden" = morphing
    ? "hidden"
    : showDraftTyped
      ? "draft"
      : converting && showConvertTyped
        ? "hold"
        : dissolving && showConvertTyped
          ? "dissolve"
          : "hidden";
  const showTyped = typedPhase !== "hidden";
  const settledInk = stableSvg || svg;
  // Only a real prior snapshot can sit under a reveal. Using live `svg` as "stable"
  // on first generate would paint full ink immediately and hide the bloom.
  const hasPriorInk = Boolean(stableSvg);
  // Live draft only keeps ink when the parent opts in (pure append). Leftover patch
  // mode after Clear must never resurrect old handwriting under new typing.
  const preserveInk = hasPriorInk && (
    morphing ||
    (showDraftTyped ? keepInk : keepInk || patching)
  );
  const showStableUnderlay = Boolean(
    preserveInk &&
      hasPriorInk &&
      (showDraftTyped || converting || dissolving || Boolean(patchIncoming) || morphing),
  );
  // Incoming ink to reveal (patch layer or full page).
  const incomingInk = patchIncoming || svg;
  // While converting, keep prior ink only — never flash the finished page before the veil runs.
  const waitingForReveal = Boolean(magicEnabled && !editor && (busy || converting) && !revealPlay);
  const inkAnimating = Boolean(magicEnabled && revealPlay && incomingInk && !editor);
  const revealInk = inkAnimating
    ? incomingInk
    : waitingForReveal
      ? ""
      : showStableUnderlay && (showDraftTyped || converting)
        ? ""
        : svg;
  const showInk = Boolean(
    (!waitingForReveal && (revealInk || (preserveInk && stableSvg))) ||
      (waitingForReveal && preserveInk && stableSvg) ||
      (inkAnimating && revealInk),
  );
  const paperFill = paperGeo.white ? "#fbfaf7" : "#f7f1dc";
  const inkVariant = !inkAnimating
    ? undefined
    : revealVariant === "soft"
      ? "soft"
      : patchIncoming || morphing || (preserveInk && revealMode === "patch")
        ? "patch"
        : "hero";
  const showMagicFx = Boolean(inkAnimating && revealVariant !== "soft");
  const useTypedRange = Boolean(
    !morphing &&
      typedRange &&
      (showDraftTyped || ((revealMode === "patch" || revealMode === "hero") && (converting || dissolving))),
  );
  const typedVisibleStart = useTypedRange ? typedRange!.start : 0;
  const typedVisibleEnd = useTypedRange ? typedRange!.end : undefined;

  const convertPhase = convertPhaseCopy({
    busy,
    converting,
    dissolving,
    morphing,
    patching: patching || preserveInk,
    done: statusTone === "done" && revealPlay,
    charCount: ghostText.length,
  });
  const showConvertFeedback = Boolean(convertPhase) && !editor && (magicEnabled || busy);

  const captionNode = convertPhase ? (
    <span className="inline-flex min-w-0 items-center gap-2">
      {convertPhase.progress < 100 ? (
        <span className="preview-caption-pulse" aria-hidden />
      ) : (
        <span className="preview-caption-check" aria-hidden />
      )}
      <span className="truncate font-medium text-ink">{convertPhase.title}</span>
    </span>
  ) : draft && ghostText.trim() && !morphing ? (
    <span>
      {keepInk
        ? "New words are typed on the page · convert when ready"
        : "Typed on your paper · see your handwriting when ready"}
    </span>
  ) : (
    caption
  );

  return (
    <section className="panel flex min-w-0 flex-col overflow-hidden p-3 sm:p-4 split:sticky split:top-4 split:max-h-[calc(100svh-2rem)]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-[10rem] truncate text-sm text-ink-muted" aria-live="polite">
          {captionNode}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="seg" role="group" aria-label="Zoom">
            <button
              type="button"
              className="seg-btn"
              disabled={zoom <= MIN_ZOOM}
              onClick={() => setZoomAround(zoom / ZOOM_STEP)}
              aria-label="Zoom out"
              title="Zoom out"
            >
              <Icon d="M5 12h14" />
            </button>
            <button
              type="button"
              className="seg-btn min-w-[3.75rem] !font-medium tabular-nums text-ink-muted"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              aria-label={`Zoom ${zoomLabel}, tap to fit page`}
              title="Fit page"
            >
              {zoomLabel}
            </button>
            <button
              type="button"
              className="seg-btn"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => setZoomAround(zoom * ZOOM_STEP)}
              aria-label="Zoom in"
              title="Zoom in"
            >
              <Icon d="M12 5v14M5 12h14" />
            </button>
          </div>
          <div className="seg" role="group" aria-label="Pages">
            <button
              type="button"
              className="seg-btn"
              disabled={pageIndex <= 0}
              onClick={() => onPageIndex(Math.max(0, pageIndex - 1))}
              aria-label="Previous page"
              title="Previous page"
            >
              <Icon d="M15 6l-6 6 6 6" />
            </button>
            <span className="seg-label min-w-[3.5rem]">
              {Math.min(pageIndex + 1, pages)} / {Math.max(pages, 1)}
            </span>
            <button
              type="button"
              className="seg-btn"
              disabled={pageIndex >= pages - 1}
              onClick={() => onPageIndex(Math.min(pages - 1, pageIndex + 1))}
              aria-label="Next page"
              title="Next page"
            >
              <Icon d="M9 6l6 6-6 6" />
            </button>
          </div>
        </div>
      </div>

      {toolbar && <div className="mb-3">{toolbar}</div>}

      {error && (
        <Alert className="mb-3" tone="error" title="Preview unavailable">
          {error}
        </Alert>
      )}

      <div
        ref={viewportRef}
        className={`relative h-[clamp(320px,68svh,760px)] shrink-0 touch-none select-none overflow-hidden rounded-[8px] border border-line sm:h-[clamp(420px,62svh,820px)] split:h-auto split:min-h-[min(68svh,720px)] split:flex-1 split:shrink ${cursorClass}`}
        style={{
          background: "radial-gradient(120% 80% at 50% 40%, #e4ddd0 0%, #d8d0c0 55%, #cdc4b2 100%)",
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        role={editor ? undefined : "img"}
        aria-label={
          editor
            ? undefined
            : "Handwriting page preview. Scroll or pinch to zoom, drag to pan when zoomed."
        }
      >
        <div
          ref={pageRef}
          className="pointer-events-none absolute left-1/2 top-1/2 will-change-transform"
          style={{
            ...strokeVars,
            width: showInk || showTyped || blankSvg ? pageW : fit.w,
            height: showInk || showTyped || blankSvg ? pageH : fit.h,
            // Translate only — sizing handles zoom so strokes stay vector-sharp.
            transform: `translate(-50%, -50%) translate(${shownPan.x}px, ${shownPan.y}px)`,
            boxShadow: "0 14px 40px rgba(48, 36, 18, 0.22)",
            borderRadius: 2,
            overflow: "hidden",
            background: paperFill,
          }}
        >
          {/* Always the selected paper template under typed text / ink. */}
          <div
            className="absolute inset-0 [&_svg]:block [&_svg]:h-full [&_svg]:w-full [&_svg]:max-h-none [&_svg]:max-w-none"
            dangerouslySetInnerHTML={{ __html: blankSvg }}
            aria-hidden
          />

          <div
            key={magicEnabled ? `ink-${revealEpoch}` : "ink-static"}
            className="preview-stage absolute inset-0"
            data-play={magicEnabled && revealPlay ? "" : undefined}
            data-ink-reveal={inkVariant || undefined}
            data-heavy={bloomMs >= 2000 ? "" : undefined}
            style={
              {
                "--preview-bloom-ms": `${bloomMs}ms`,
                "--preview-sweep-ms": `${Math.round(bloomMs * 0.92)}ms`,
              } as React.CSSProperties
            }
          >
            {showMagicFx && <div className="preview-glow" aria-hidden />}
            {showStableUnderlay && stableSvg && (
              <div
                className="preview-ink-stable absolute inset-0 [&_svg]:block [&_svg]:h-full [&_svg]:w-full [&_svg]:max-h-none [&_svg]:max-w-none"
                dangerouslySetInnerHTML={{ __html: stableSvg }}
                aria-hidden
              />
            )}
            {showInk && revealInk && (
              <div
                key={inkAnimating ? `bloom-${revealEpoch}` : "ink-settled"}
                className={`preview-ink-frame absolute inset-0 ${inkAnimating ? "preview-ink" : ""}`}
                data-variant={inkVariant}
                data-play={inkAnimating ? "" : undefined}
              >
                <div
                  className="preview-ink-body absolute inset-0 [&_svg]:block [&_svg]:h-full [&_svg]:w-full [&_svg]:max-h-none [&_svg]:max-w-none"
                  // Server/locally built SVG (paths from numbers) — not user HTML.
                  dangerouslySetInnerHTML={{ __html: revealInk }}
                  aria-hidden={editor ? true : undefined}
                />
                {inkAnimating && revealVariant !== "soft" && (
                  <div
                    className="preview-ink-veil"
                    style={{ background: paperFill }}
                    aria-hidden
                  />
                )}
              </div>
            )}
            {showMagicFx && (
              <>
                <div className="ink-sweep" aria-hidden />
                <div className="ink-spark" aria-hidden />
              </>
            )}
            {showTyped && (
              <PaperTypedLayer
                // Stable key — changing the range must not remount (that re-animated every letter).
                key="typed-live"
                text={ghostText}
                paperId={paperId}
                inkHex={inkHex}
                phase={typedPhase}
                play={!reduceMotion}
                pageHeightPx={pageH}
                visibleStart={typedVisibleStart}
                visibleEnd={typedVisibleEnd}
              />
            )}
          </div>

          {!svg && !showTyped && (
            <div className="preview-empty absolute inset-0 text-ink-muted">
              {error ? (
                <p className="text-sm">Fix the preview issue above, then try again.</p>
              ) : busy ? (
                <>
                  <span className="preview-empty-mark" aria-hidden>
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M4 19 V7 M4 7 C8 7 9 11 12 11 C15 11 16 7 20 7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <p className="text-sm font-medium text-ink">Preparing your page…</p>
                </>
              ) : (
                <>
                  <span className="preview-empty-mark" aria-hidden>
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M5 19 L8 8 L19 5 L16 16 Z M8 8 L16 16" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <p className="text-sm font-medium text-ink">Your page waits here</p>
                  <p className="max-w-[16rem] text-xs text-ink-faint">
                    Type on the left, then see it bloom into your handwriting.
                  </p>
                </>
              )}
            </div>
          )}

          {editor?.overlay && (
            <svg
              className="absolute inset-0 h-full w-full"
              viewBox={`0 0 ${editor.pageSize.w} ${editor.pageSize.h}`}
              preserveAspectRatio="none"
              aria-hidden
            >
              {editor.overlay}
            </svg>
          )}
          {showConvertFeedback && convertPhase && (
            <div
              className="preview-convert"
              data-tone={convertPhase.progress >= 100 ? "done" : "busy"}
              role="status"
              aria-live="polite"
              aria-busy={convertPhase.progress < 100}
            >
              <div className="preview-convert-copy">
                <p className="preview-convert-title">{convertPhase.title}</p>
                <p className="preview-convert-detail">{convertPhase.detail}</p>
              </div>
              <div
                className="preview-convert-track"
                aria-hidden={convertPhase.progress >= 100}
              >
                <span
                  className="preview-convert-fill"
                  style={{ width: `${convertPhase.progress}%` }}
                  data-indeterminate={convertPhase.progress < 100 && busy ? "" : undefined}
                />
              </div>
            </div>
          )}
        </div>
        <p className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/40 px-2 py-0.5 text-[10px] font-medium tracking-wide text-white/90">
          {showConvertFeedback ? (convertPhase?.progress ?? 0) < 100 ? "Writing in your hand…" : "Ready" : hint}
        </p>
      </div>
    </section>
  );
}
