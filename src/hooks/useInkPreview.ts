"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, useTransition } from "react";
import { errorFromResponse, friendlyError } from "@/components/ui/Alert";

type PreviewCache = {
  key: string;
  svgs: string[];
  from: number;
  pages: number;
  missing: string[];
};

function payloadKey(body: Record<string, unknown>): string {
  const { pageIndex: _page, ...rest } = body;
  return JSON.stringify(rest);
}

export function useInkPreview(payload: Record<string, unknown>, enabled = true) {
  const [cache, setCache] = useState<PreviewCache | null>(null);
  const [pageIndex, setPageIndexState] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const lastTextRef = useRef(String(payload.text ?? ""));
  const cacheRef = useRef<PreviewCache | null>(null);
  useEffect(() => {
    cacheRef.current = cache;
  }, [cache]);

  const key = useMemo(() => payloadKey(payload), [payload]);

  const svg = useMemo(() => {
    if (!cache?.svgs?.length) return "";
    const local = pageIndex - cache.from;
    if (local >= 0 && local < cache.svgs.length) return cache.svgs[local] ?? "";
    return cache.svgs[0] ?? "";
  }, [cache, pageIndex]);

  const pages = cache?.pages ?? 1;
  const missing = cache?.missing ?? [];

  const setPageIndex = (n: number) => {
    startTransition(() => setPageIndexState(n));
  };

  const runPreview = useEffectEvent(async (body: Record<string, unknown>, page: number) => {
    if (!enabled || !body.handId) {
      setError(enabled ? "Choose a handwriting profile first." : null);
      setBusy(false);
      return;
    }

    const nextKey = payloadKey(body);
    const hit = cacheRef.current;
    if (hit && hit.key === nextKey && page >= hit.from && page < hit.from + hit.svgs.length) {
      setBusy(false);
      setError(null);
      return;
    }

    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    const seq = ++seqRef.current;

    // Nothing to write: show the empty-page placeholder instead of asking the server.
    if (!String(body.text ?? "").trim()) {
      setCache({ key: nextKey, svgs: [], from: 0, pages: 1, missing: [] });
      setPageIndexState(0);
      setError(null);
      setBusy(false);
      return;
    }
    setBusy(true);

    try {
      const res = await fetch("/api/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, pageIndex: page }),
        signal: ac.signal,
      });
      if (seq !== seqRef.current) return;
      if (!res.ok) {
        throw new Error(await errorFromResponse(res, "Couldn’t update the preview."));
      }
      const data = await res.json().catch(() => ({}));
      if (seq !== seqRef.current) return;

      const svgs: string[] = Array.isArray(data.svgs)
        ? data.svgs.map((s: unknown) => String(s ?? "")).filter(Boolean)
        : data.svg
          ? [String(data.svg)]
          : [];
      if (!svgs.length) {
        throw new Error("Preview came back empty. Try again.");
      }

      const from = Math.max(0, Number(data.svgFrom ?? 0) || 0);
      const total = Math.max(1, Number(data.pages ?? svgs.length) || 1);

      setCache({
        key: nextKey,
        svgs,
        from,
        pages: total,
        missing: Array.isArray(data.missing) ? data.missing.map(String) : [],
      });
      if (page >= total) setPageIndexState(0);
      setError(null);
    } catch (e) {
      if (ac.signal.aborted || seq !== seqRef.current) return;
      setError(friendlyError(e, "Couldn’t update the preview."));
    } finally {
      if (seq === seqRef.current) setBusy(false);
    }
  });

  useEffect(() => {
    if (!enabled) return;
    const text = String(payload.text ?? "");
    const textChanged = lastTextRef.current !== text;
    lastTextRef.current = text;
    // Pref tweaks can burst; committed text changes should feel immediate.
    const delay = textChanged ? 0 : 40;
    const t = window.setTimeout(() => {
      void runPreview(payload, pageIndex);
    }, delay);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  useEffect(() => {
    if (!enabled) return;
    const hit = cacheRef.current;
    if (!hit || hit.key !== key) return;
    if (pageIndex >= hit.from && pageIndex < hit.from + hit.svgs.length) return;
    void runPreview(payload, pageIndex);
  }, [pageIndex, key, enabled, payload]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  /** Drop cached ink immediately (Clear / wiped input) so old letters cannot reappear. */
  const clear = () => {
    abortRef.current?.abort();
    seqRef.current += 1;
    lastTextRef.current = "";
    cacheRef.current = null;
    setCache(null);
    setPageIndexState(0);
    setBusy(false);
    setError(null);
  };

  return {
    svg,
    pages,
    missing,
    pageIndex,
    setPageIndex,
    busy,
    error,
    clear,
  };
}
