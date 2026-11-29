"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Alert, friendlyError } from "@/components/ui/Alert";
import { writeDraft } from "@/lib/draft";
import { PAPERS, type PaperId } from "@/lib/ink/types";

type Item = {
  id: string;
  created_at: string;
  input_text: string;
  settings: Record<string, unknown> | null;
  output_path: string | null;
};

function itemTitle(text: string): string {
  const line = text.split("\n").find((l) => l.trim()) ?? "";
  return line.replace(/^#+\s*/, "").trim() || "Untitled";
}

function itemFormat(item: Item): "pdf" | "goodnotes" {
  const format = item.settings?.format;
  if (format === "pdf" || item.output_path?.endsWith(".pdf")) return "pdf";
  return "goodnotes";
}

function fileName(item: Item): string {
  const slug = itemTitle(item.input_text)
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 40);
  return `${slug || "InkConvert"}.${itemFormat(item)}`;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function LibraryClient({ items }: { items: Item[] }) {
  const router = useRouter();
  const [errorById, setErrorById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  async function download(item: Item) {
    if (!item.output_path) return;
    setErrorById((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    setBusyId(item.id);
    try {
      const supabase = createClient();
      const { data, error: err } = await supabase.storage.from("outputs").download(item.output_path);
      if (err || !data) {
        setErrorById((prev) => ({
          ...prev,
          [item.id]: friendlyError(err?.message, "Couldn’t download that file."),
        }));
        return;
      }
      const url = URL.createObjectURL(data);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName(item);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setErrorById((prev) => ({
        ...prev,
        [item.id]: friendlyError(err, "Couldn’t download that file."),
      }));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(item: Item) {
    setBusyId(item.id);
    try {
      const supabase = createClient();
      if (item.output_path) {
        const { error: fileErr } = await supabase.storage.from("outputs").remove([item.output_path]);
        if (fileErr) throw fileErr;
      }
      const { error: rowErr } = await supabase.from("generations").delete().eq("id", item.id);
      if (rowErr) throw rowErr;
      setConfirmId(null);
      router.refresh();
    } catch (err) {
      setErrorById((prev) => ({ ...prev, [item.id]: friendlyError(err, "Couldn’t delete that page.") }));
    } finally {
      setBusyId(null);
    }
  }

  function writeAgain(item: Item) {
    writeDraft(item.input_text);
    router.push("/create");
  }

  return (
    <div className="fade-in space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink sm:text-4xl">Library</h1>
        <p className="mt-1 text-ink-muted">Everything you’ve downloaded, ready to download again or edit.</p>
      </div>

      {!items.length ? (
        <div className="panel flex flex-col items-start gap-4 p-6 sm:p-8">
          <div>
            <h2 className="font-display text-2xl text-ink">Nothing here yet</h2>
            <p className="mt-1 max-w-md text-ink-muted">
              When you download a page from Write, a copy is saved here so you can get it again on any device.
            </p>
          </div>
          <Link href="/create" className="btn btn-primary">
            Start writing
          </Link>
        </div>
      ) : (
        <ul className="panel divide-y divide-line">
          {items.map((item) => {
            const format = itemFormat(item);
            const paperId = item.settings?.paperId as PaperId | undefined;
            const paper = paperId ? PAPERS[paperId]?.label : undefined;
            return (
              <li key={item.id} className="space-y-3 px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-[14rem]">
                    <p className="truncate font-medium text-ink">{itemTitle(item.input_text)}</p>
                    <p className="mt-0.5 text-xs text-ink-faint">
                      <time dateTime={item.created_at} suppressHydrationWarning>
                        {dateFormat.format(new Date(item.created_at))}
                      </time>{" "}
                      ·{" "}
                      {format === "pdf" ? "PDF" : "GoodNotes"}
                      {paper ? ` · ${paper}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {confirmId === item.id ? (
                      <span className="flex items-center gap-2 text-sm">
                        <span className="text-ink-muted">Delete for good?</span>
                        <button
                          type="button"
                          className="btn !bg-danger !py-1.5 text-sm text-white hover:!opacity-90"
                          disabled={busyId === item.id}
                          onClick={() => void remove(item)}
                        >
                          {busyId === item.id ? "Deleting…" : "Delete"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary !py-1.5 text-sm"
                          onClick={() => setConfirmId(null)}
                        >
                          Keep
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="rounded-full px-3 py-1.5 text-sm text-ink-faint transition-colors hover:bg-white/60 hover:text-danger"
                        onClick={() => setConfirmId(item.id)}
                      >
                        Delete
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary !py-1.5 text-sm"
                      onClick={() => writeAgain(item)}
                      title="Open this text in Write"
                    >
                      Write again
                    </button>
                    {item.output_path && (
                      <button
                        type="button"
                        className="btn btn-primary !py-1.5 text-sm"
                        disabled={busyId === item.id}
                        onClick={() => void download(item)}
                      >
                        {busyId === item.id ? "Downloading…" : "Download"}
                      </button>
                    )}
                  </div>
                </div>
                {errorById[item.id] && (
                  <Alert tone="error" title="Something went wrong">
                    {errorById[item.id]}
                  </Alert>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
