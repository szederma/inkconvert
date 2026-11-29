"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { friendlyError } from "@/components/ui/Alert";
import { AlertIcon, CheckIcon, FileIcon, SpinnerIcon, UploadIcon } from "./icons";

export type UploadResult = {
  glyphsAdded: number;
  /** Distinct characters newly saved from this file. */
  addedChars: string[];
  status: string;
  coverage: Record<string, number>;
  warnings: string[];
  sentencesFilled: number;
  penApplied: string | null;
  metrics: { wordSpacing?: number; letterSpacing?: number; slant?: number } | null;
  missingRequired: string[];
};

const STAGES = [
  "Uploading your notebook",
  "Opening the pages",
  "Finding your letters",
  "Learning spacing and slant",
  "Detecting pen and ink colour",
  "Saving to your profile",
];

/** Time each server-side stage is shown while we wait (the server doesn't stream progress). */
const STAGE_MS = 1100;
const MAX_BYTES = 50 * 1024 * 1024;

type Phase = "idle" | "uploading" | "processing" | "finishing" | "error";

function uploadErrorMeta(message: string | null) {
  const text = (message ?? "").toLowerCase();
  if (
    text.includes("isn’t an inkconvert character sheet") ||
    text.includes("isn't an inkconvert character sheet") ||
    text.includes("not an inkconvert") ||
    text.includes("only the sheet you download")
  ) {
    return {
      title: "Not an InkConvert sheet",
      hint:
        "Any other GoodNotes notebook is rejected. Download the sheet from this setup (or Handwriting), fill that exact file, then export it as .goodnotes.",
    };
  }
  if (
    text.includes("misaligned") ||
    text.includes("wrong letters") ||
    text.includes("matches multiple letter regions") ||
    text.includes("different inkconvert sheet") ||
    text.includes("different sheet version") ||
    text.includes("language set we expected") ||
    text.includes("selected-letters sheet") ||
    text.includes("almost none of it sits")
  ) {
    return {
      title: "Wrong or mismatched sheet detected",
      hint:
        "InkConvert stopped this upload before saving anything because the template version or box alignment did not look trustworthy enough.",
    };
  }
  if (text.includes("couldn’t match it confidently") || text.includes("sentence lines")) {
    return {
      title: "Handwriting found, but not safely matched",
      hint:
        "We found ink, but not enough of it could be matched confidently to the expected template boxes and lines.",
    };
  }
  return {
    title: "Couldn’t read this file",
    hint:
      "Only the InkConvert sheet from this setup or Handwriting works. Export that notebook from GoodNotes as .goodnotes (not PDF).",
  };
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function parseResult(data: Record<string, unknown>): UploadResult {
  const stats = (data.stats as Record<string, unknown> | undefined) ?? {};
  return {
    glyphsAdded: Number(data.glyphsAdded ?? 0) || 0,
    addedChars: Array.isArray(data.addedChars) ? data.addedChars.map(String) : [],
    status: String(data.status ?? "training"),
    coverage: (data.coverage as Record<string, number>) ?? {},
    warnings: Array.isArray(data.warnings) ? data.warnings.map(String) : [],
    sentencesFilled: Number(data.sentencesFilled ?? 0) || 0,
    penApplied: typeof data.penApplied === "string" && data.penApplied ? data.penApplied : null,
    metrics: (data.metrics as UploadResult["metrics"]) ?? null,
    missingRequired: Array.isArray(stats.missingRequired) ? stats.missingRequired.map(String) : [],
  };
}

export function UploadPanel({
  handId,
  langs,
  onDone,
}: {
  handId: string;
  langs: string[];
  onDone: (result: UploadResult) => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [uploadFrac, setUploadFrac] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [stage, setStage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const resultRef = useRef<UploadResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef(0);
  const handOver = useEffectEvent(() => {
    if (resultRef.current) onDone(resultRef.current);
  });

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

  useEffect(() => () => xhrRef.current?.abort(), []);

  // While the server reads the ink, walk through the stages (last one waits for the response).
  useEffect(() => {
    if (phase !== "processing") return;
    const start = performance.now();
    const id = window.setInterval(() => {
      const t = performance.now() - start;
      setElapsed(t);
      setStage(Math.min(STAGES.length - 1, 1 + Math.floor(t / STAGE_MS)));
    }, 100);
    return () => window.clearInterval(id);
  }, [phase]);

  // Response arrived: finish the stage list quickly, then show what was learned.
  useEffect(() => {
    if (phase !== "finishing") return;
    let s = Math.max(1, stageRef.current);
    let done: number | undefined;
    const id = window.setInterval(() => {
      s += 1;
      setStage(s);
      if (s >= STAGES.length) {
        window.clearInterval(id);
        done = window.setTimeout(handOver, 220);
      }
    }, 90);
    return () => {
      window.clearInterval(id);
      if (done) window.clearTimeout(done);
    };
  }, [phase]);

  function fail(message: string) {
    xhrRef.current = null;
    setError(message);
    setPhase("error");
  }

  function reset() {
    xhrRef.current?.abort();
    xhrRef.current = null;
    setPhase("idle");
    setFile(null);
    setError(null);
    setUploadFrac(0);
    setElapsed(0);
    setStage(0);
    if (inputRef.current) inputRef.current.value = "";
  }

  function start(f: File | null | undefined) {
    if (!f) return;
    const name = (f.name || "").toLowerCase();
    setFile({ name: f.name || "notebook", size: f.size });
    if (/\.(pdf|png|jpe?g|heic|webp)$/.test(name)) {
      fail("That’s a PDF or image. In GoodNotes choose Export → GoodNotes format so we get your pen strokes.");
      return;
    }
    if (!name.endsWith(".goodnotes")) {
      fail("Please choose the .goodnotes file exported from GoodNotes.");
      return;
    }
    if (f.size > MAX_BYTES) {
      fail("That file is over 50 MB. Export just the character sheet notebook and try again.");
      return;
    }

    setError(null);
    setUploadFrac(0);
    setElapsed(0);
    setStage(0);
    setPhase("uploading");

    const fd = new FormData();
    fd.set("file", f);
    fd.set("handId", handId);
    fd.set("langs", langs.join(","));

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;
    xhr.open("POST", "/api/upload");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setUploadFrac(e.loaded / Math.max(1, e.total));
    };
    xhr.upload.onload = () => {
      setUploadFrac(1);
      setPhase((p) => (p === "uploading" ? "processing" : p));
    };
    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        /* non-JSON body */
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        const raw = data.error ?? data.message;
        fail(
          raw
            ? friendlyError(raw, "Upload failed. Please try again.")
            : xhr.status === 401
              ? friendlyError("Unauthorized")
              : "Upload failed. Please try again.",
        );
        return;
      }
      xhrRef.current = null;
      resultRef.current = parseResult(data);
      setUploadFrac(1);
      setPhase("finishing");
    };
    xhr.onerror = () => fail(friendlyError("failed to fetch"));
    xhr.send(fd);
  }

  const busy = phase === "uploading" || phase === "processing" || phase === "finishing";
  const pct =
    phase === "uploading"
      ? 3 + uploadFrac * 30
      : phase === "processing"
        ? 33 + 62 * (1 - Math.exp(-elapsed / 4200))
        : phase === "finishing"
          ? stage >= STAGES.length
            ? 100
            : Math.max(95, 33 + (62 * stage) / STAGES.length)
          : 0;
  const currentLabel =
    phase === "uploading"
      ? STAGES[0]
      : stage >= STAGES.length
        ? "All done"
        : STAGES[Math.min(stage, STAGES.length - 1)];
  const errorMeta = uploadErrorMeta(error);

  if (phase === "idle") {
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          start(e.dataTransfer.files?.[0]);
        }}
        className={`flex flex-col items-center justify-center rounded-[14px] border-2 border-dashed px-6 py-10 text-center transition-[background-color,border-color] duration-200 sm:py-14 ${
          dragOver ? "border-accent bg-accent-soft/60" : "border-line bg-white/35"
        }`}
      >
        <span
          className={`flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent transition-transform duration-200 ${
            dragOver ? "scale-110" : ""
          }`}
        >
          <UploadIcon className="h-6 w-6" />
        </span>
        <p className="mt-4 font-semibold text-ink">
          {dragOver ? "Drop to upload" : "Drop your filled InkConvert sheet here"}
        </p>
        <p className="mt-1 text-sm text-ink-muted">
          The .goodnotes export of the sheet you downloaded — not another notebook
        </p>
        <label className="btn btn-primary mt-5 cursor-pointer focus-within:ring-2 focus-within:ring-accent/40">
          Choose file
          <input
            ref={inputRef}
            type="file"
            accept=".goodnotes,application/octet-stream"
            className="sr-only"
            onChange={(e) => start(e.target.files?.[0])}
          />
        </label>
        <p className="mt-4 text-xs leading-relaxed text-ink-faint">
          Only InkConvert sheets are accepted · up to 50 MB · partly filled is fine
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-[14px] border border-line bg-white/45 p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] ${
            phase === "error" ? "bg-[#f8eeec] text-danger" : "bg-accent-soft text-accent"
          }`}
        >
          {phase === "error" ? <AlertIcon className="h-5 w-5" /> : <FileIcon className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">{file?.name}</p>
          <p className="text-xs text-ink-faint">{file ? formatBytes(file.size) : ""}</p>
        </div>
        {busy && phase !== "finishing" && (
          <button type="button" className="btn btn-secondary" onClick={reset}>
            Cancel
          </button>
        )}
      </div>

      {phase === "error" ? (
        <div className="mt-5" role="alert">
          <p className="text-sm font-semibold text-danger">{errorMeta.title}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">{error}</p>
          <p className="mt-2 text-xs leading-relaxed text-ink-faint">
            {errorMeta.hint} Export and upload the exact notebook as{" "}
            <span className="font-medium text-ink">.goodnotes</span>.
          </p>
          <button type="button" className="btn btn-primary mt-4" onClick={reset}>
            Choose another file
          </button>
        </div>
      ) : (
        <>
          <div className="mt-5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium text-ink" aria-live="polite">
                {currentLabel}
              </span>
              <span className="tabular-nums text-ink-faint">{Math.round(pct)}%</span>
            </div>
            <div
              className={`mt-2 h-2 overflow-hidden rounded-full bg-paper-deep ${pct < 100 ? "progress-sheen" : ""}`}
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(pct)}
            >
              <div
                className={`progress-fill h-full w-full rounded-full ${pct >= 100 ? "bg-ok" : "bg-accent"}`}
                style={{ transform: `scaleX(${pct / 100})` }}
              />
            </div>
          </div>

          <ol className="mt-5 space-y-2.5">
            {STAGES.map((label, i) => {
              const state = i < stage || stage >= STAGES.length ? "done" : i === stage ? "active" : "todo";
              return (
                <li key={label} className="flex items-center gap-3 text-sm">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                    {state === "done" ? (
                      <span className="pop-in flex h-5 w-5 items-center justify-center rounded-full bg-ok text-white">
                        <CheckIcon className="h-3 w-3" animated />
                      </span>
                    ) : state === "active" ? (
                      <SpinnerIcon className="h-4 w-4 text-accent" />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-line" />
                    )}
                  </span>
                  <span
                    className={`transition-colors duration-200 ${
                      state === "done" ? "text-ink-muted" : state === "active" ? "font-medium text-ink" : "text-ink-faint"
                    }`}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
