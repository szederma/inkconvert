"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { errorFromResponse, friendlyError } from "@/components/ui/Alert";
import { paperGeometry, runInkLayout } from "@/lib/ink/job";
import { renderPreviewSvg } from "@/lib/ink/layout/previewSvg";
import { resolvePen } from "@/lib/ink/pens";
import { parseSegmentSeeds } from "@/lib/ink/segmentSeeds";
import { isPaperId, type Glyph, type PaperId } from "@/lib/ink/types";
import type { CaretMap } from "@/lib/ink/layout/caret";

type HandData = {
  handId: string;
  glyphs: Glyph[];
  metrics: Parameters<typeof runInkLayout>[5];
};

/**
 * On-device layout: the hand is fetched once, then every keystroke re-lays out locally
 * with the exact same pipeline the download uses.
 */
export function useLocalInk(payload: Record<string, unknown>, enabled: boolean) {
  const handId = String(payload.handId ?? "");
  const [hand, setHand] = useState<HandData | null>(null);
  const [failure, setFailure] = useState<{ handId: string; message: string } | null>(null);
  const loadError = failure?.handId === handId ? failure.message : null;

  useEffect(() => {
    if (!enabled || !handId || hand?.handId === handId) return;
    const ac = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/hand/glyphs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ handId }),
          signal: ac.signal,
        });
        if (!res.ok) throw new Error(await errorFromResponse(res, "Couldn’t load your handwriting."));
        const data = await res.json();
        setHand({ handId, glyphs: data.glyphs ?? [], metrics: data.metrics ?? {} });
      } catch (e) {
        if (ac.signal.aborted) return;
        setFailure({ handId, message: friendlyError(e, "Couldn’t load your handwriting.") });
      }
    })();
    return () => ac.abort();
  }, [enabled, handId, hand?.handId]);

  // Typing stays responsive on long texts; the page catches up a frame later.
  const deferred = useDeferredValue(payload);

  const layout = useMemo(() => {
    if (!hand || hand.handId !== handId) return null;
    const paperId: PaperId = isPaperId(deferred.paperId) ? deferred.paperId : "ruled-yellow";
    try {
      const result = runInkLayout(
        String(deferred.text ?? ""),
        hand.glyphs,
        resolvePen(deferred),
        paperId,
        Number(deferred.seed ?? 1) || 1,
        hand.metrics,
        parseSegmentSeeds(deferred.segmentSeeds),
        { trackCaret: true },
      );
      return { result, paper: paperGeometry(paperId) };
    } catch {
      return null;
    }
  }, [hand, handId, deferred]);

  const pages = Math.max(1, layout?.result.doc.pages.length ?? 1);

  const renderPage = useCallback(
    (pageIndex: number) => {
      if (!layout) return "";
      const safe = Math.min(Math.max(0, pageIndex), pages - 1);
      return renderPreviewSvg(layout.result.doc, safe, layout.paper);
    },
    [layout, pages],
  );

  return {
    loading: enabled && Boolean(handId) && !layout && !loadError,
    error: loadError,
    pages,
    renderPage,
    missing: layout?.result.missing ?? [],
    caret: (layout?.result.caret ?? null) as CaretMap | null,
    paper: layout?.paper ?? null,
  };
}
