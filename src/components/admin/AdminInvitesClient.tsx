"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Alert, friendlyError } from "@/components/ui/Alert";
import { inviteStatus, type InviteCodeRow, type InviteStatus } from "@/lib/auth/invites";

const EXPIRE_OPTIONS = [
  { value: "", label: "Never expires" },
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
] as const;

const STATUS_LABEL: Record<InviteStatus, string> = {
  active: "Active",
  exhausted: "Used up",
  expired: "Expired",
  revoked: "Revoked",
};

function formatWhen(iso: string | null) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AdminInvitesClient() {
  const [invites, setInvites] = useState<InviteCodeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [maxUses, setMaxUses] = useState("1");
  const [expiresIn, setExpiresIn] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/admin/invites", { credentials: "same-origin" });
      const data = (await res.json().catch(() => ({}))) as {
        invites?: InviteCodeRow[];
        error?: string;
      };
      if (!res.ok) {
        setError(friendlyError(data.error, "Couldn’t load invite codes."));
        return;
      }
      setInvites(data.invites ?? []);
    } catch (err) {
      setError(friendlyError(err, "Couldn’t load invite codes."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => {
    const now = Date.now();
    let active = 0;
    let spent = 0;
    for (const row of invites) {
      const s = inviteStatus(row, now);
      if (s === "active") active += 1;
      else spent += 1;
    }
    return { active, spent, total: invites.length };
  }, [invites]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          label: label.trim() || undefined,
          maxUses: Number(maxUses) || 1,
          expiresInDays: expiresIn ? Number(expiresIn) : null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        invite?: InviteCodeRow;
        error?: string;
      };
      if (!res.ok || !data.invite) {
        setError(friendlyError(data.error, "Couldn’t create invite code."));
        return;
      }
      setInvites((prev) => [data.invite!, ...prev]);
      setLabel("");
      setMaxUses("1");
      setExpiresIn("");
      setNotice(`Created ${data.invite.code}`);
      try {
        await navigator.clipboard.writeText(data.invite.code);
        setCopiedId(data.invite.id);
        window.setTimeout(() => setCopiedId(null), 1800);
      } catch {
        /* clipboard optional */
      }
    } catch (err) {
      setError(friendlyError(err, "Couldn’t create invite code."));
    } finally {
      setCreating(false);
    }
  }

  async function copyCode(row: InviteCodeRow) {
    try {
      await navigator.clipboard.writeText(row.code);
      setCopiedId(row.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setError("Couldn’t copy to clipboard.");
    }
  }

  async function revoke(row: InviteCodeRow) {
    if (revokingId || inviteStatus(row) === "revoked") return;
    setRevokingId(row.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/invites/${row.id}/revoke`, {
        method: "POST",
        credentials: "same-origin",
      });
      const data = (await res.json().catch(() => ({}))) as {
        invite?: InviteCodeRow;
        error?: string;
      };
      if (!res.ok || !data.invite) {
        setError(friendlyError(data.error, "Couldn’t revoke that invite."));
        return;
      }
      setInvites((prev) => prev.map((item) => (item.id === row.id ? data.invite! : item)));
      setNotice(`Revoked ${data.invite.code}`);
    } catch (err) {
      setError(friendlyError(err, "Couldn’t revoke that invite."));
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="admin-invites mx-auto w-full max-w-3xl space-y-6">
      <header className="space-y-2">
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-ink-faint">Admin</p>
        <h1 className="font-display text-[1.85rem] leading-tight text-ink sm:text-[2.25rem]">Invite codes</h1>
        <p className="max-w-xl text-[0.95rem] leading-relaxed text-ink-muted">
          Create single-use or multi-use codes. New accounts need a valid code — only you can manage them.
        </p>
      </header>

      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Active", value: stats.active },
          { label: "Closed", value: stats.spent },
          { label: "Total", value: stats.total },
        ].map((item) => (
          <div key={item.label} className="panel px-4 py-3 text-center">
            <p className="font-display text-2xl text-ink tabular-nums">{item.value}</p>
            <p className="mt-0.5 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-faint">
              {item.label}
            </p>
          </div>
        ))}
      </div>

      <section className="panel space-y-4 p-5 sm:p-6">
        <div>
          <h2 className="font-display text-xl text-ink">New invite</h2>
          <p className="mt-1 text-sm text-ink-muted">Codes copy to your clipboard when created.</p>
        </div>
        <form onSubmit={onCreate} className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5 text-sm sm:col-span-2">
            <span className="font-medium text-ink-muted">Note (optional)</span>
            <input
              className="field"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Friend, beta tester, press…"
              maxLength={120}
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-muted">Max uses</span>
            <input
              className="field"
              type="number"
              min={1}
              max={500}
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-muted">Expires</span>
            <select className="field" value={expiresIn} onChange={(e) => setExpiresIn(e.target.value)}>
              {EXPIRE_OPTIONS.map((opt) => (
                <option key={opt.label} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <div className="sm:col-span-2">
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? "Creating…" : "Create invite code"}
            </button>
          </div>
        </form>
      </section>

      {notice ? (
        <Alert tone="success" title="Done">
          {notice}
        </Alert>
      ) : null}
      {error ? (
        <Alert tone="error" title="Something went wrong">
          {error}
        </Alert>
      ) : null}

      <section className="panel overflow-hidden p-0">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="font-display text-xl text-ink">Your codes</h2>
          <p className="mt-1 text-sm text-ink-muted">Newest first. Revoke anytime to stop further signups.</p>
        </div>

        {loading ? (
          <p className="px-5 py-8 text-sm text-ink-muted sm:px-6">Loading invite codes…</p>
        ) : invites.length === 0 ? (
          <p className="px-5 py-8 text-sm text-ink-muted sm:px-6">
            No codes yet. Create one above and share it with someone you trust.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {invites.map((row) => {
              const status = inviteStatus(row);
              return (
                <li key={row.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="rounded-md bg-paper-deep/70 px-2 py-1 font-mono text-[0.9rem] tracking-wide text-ink">
                        {row.code}
                      </code>
                      <span className={`invite-status invite-status-${status}`}>{STATUS_LABEL[status]}</span>
                    </div>
                    <p className="text-sm text-ink-muted">
                      {row.label ? <span className="text-ink">{row.label} · </span> : null}
                      {row.uses_count}/{row.max_uses} used
                      {row.expires_at ? ` · expires ${formatWhen(row.expires_at)}` : ""}
                    </p>
                    <p className="text-xs text-ink-faint">
                      Created {formatWhen(row.created_at)}
                      {row.last_used_at ? ` · last used ${formatWhen(row.last_used_at)}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button type="button" className="btn btn-secondary !px-3 !py-1.5 text-sm" onClick={() => void copyCode(row)}>
                      {copiedId === row.id ? "Copied" : "Copy"}
                    </button>
                    {status === "active" ? (
                      <button
                        type="button"
                        className="btn btn-secondary !border-danger/35 !px-3 !py-1.5 !text-danger text-sm hover:!bg-[#f8eeec]"
                        disabled={revokingId === row.id}
                        onClick={() => void revoke(row)}
                      >
                        {revokingId === row.id ? "Revoking…" : "Revoke"}
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
