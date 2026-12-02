"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LEGAL_DOCS, LEGAL_DOC_IDS } from "@/lib/legal/config";
import { FormEvent, useState } from "react";
import { Alert, friendlyError } from "@/components/ui/Alert";
import { Modal } from "@/components/ui/Modal";
import { SignOutButton } from "@/components/SignOutButton";
import { clearDraft } from "@/lib/draft";
import { isAdminEmail } from "@/lib/auth/admin";

type Acceptance = { document: string; version: string; accepted_at: string };

const acceptedFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });

export function AccountClient({ email, acceptances }: { email: string; acceptances: Acceptance[] }) {
  const admin = isAdminEmail(email);
  const router = useRouter();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);

  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  function closePassword() {
    if (passwordBusy) return;
    setPasswordOpen(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError(null);
  }

  function closeDelete() {
    if (deleteBusy) return;
    setDeleteOpen(false);
    setDeletePassword("");
    setDeleteConfirm("");
    setDeleteError(null);
  }

  async function onChangePassword(e: FormEvent) {
    e.preventDefault();
    if (passwordBusy) return;
    setPasswordMsg(null);
    setPasswordError(null);

    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation don’t match.");
      return;
    }

    setPasswordBusy(true);
    try {
      const res = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPasswordError(friendlyError(data.error, "Couldn’t update your password."));
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordOpen(false);
      setPasswordMsg("Password updated. Use the new password next time you sign in.");
    } catch (err) {
      setPasswordError(friendlyError(err, "Couldn’t update your password."));
    } finally {
      setPasswordBusy(false);
    }
  }

  async function onDeleteAccount(e: FormEvent) {
    e.preventDefault();
    if (deleteBusy) return;
    setDeleteError(null);

    if (deleteConfirm.trim().toUpperCase() !== "DELETE") {
      setDeleteError("Type DELETE to confirm.");
      return;
    }

    setDeleteBusy(true);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ password: deletePassword, confirm: deleteConfirm }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setDeleteError(friendlyError(data.error, "Couldn’t delete your account."));
        setDeleteBusy(false);
        return;
      }
      clearDraft();
      router.replace("/?deleted=1");
      router.refresh();
    } catch (err) {
      setDeleteError(friendlyError(err, "Couldn’t delete your account."));
      setDeleteBusy(false);
    }
  }

  return (
    <div className="fade-in mx-auto max-w-2xl space-y-8 py-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-3xl text-ink sm:text-4xl">Account</h1>
          <p className="mt-2 text-ink-muted">
            Signed in as <span className="font-medium text-ink">{email}</span>
          </p>
        </div>
        <SignOutButton className="btn btn-secondary !px-4 !py-2" />
      </div>

      {admin ? (
        <section className="panel space-y-3 p-5 sm:p-6">
          <h2 className="font-display text-2xl text-ink">Admin</h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            Create and revoke invite codes for new registrations.
          </p>
          <Link className="btn btn-primary inline-flex" href="/admin/invites">
            Manage invite codes
          </Link>
        </section>
      ) : null}

      <section className="panel space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-md">
            <h2 className="font-display text-2xl text-ink">Password</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              Keep your account secure. You’ll need your current password to set a new one.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary shrink-0"
            onClick={() => {
              setPasswordMsg(null);
              setPasswordError(null);
              setPasswordOpen(true);
            }}
          >
            Change password
          </button>
        </div>
        {passwordMsg ? (
          <Alert tone="success" title="Password changed">
            {passwordMsg}
          </Alert>
        ) : null}
      </section>

      <section className="panel space-y-5 p-5 sm:p-6">
        <div>
          <h2 className="font-display text-2xl text-ink">Your data and legal documents</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">
            Download a copy of everything InkConvert stores about you, or review what you agreed to.
          </p>
        </div>

        <ul className="divide-y divide-line rounded-[12px] border border-line bg-white/50">
          {LEGAL_DOC_IDS.map((id) => {
            const doc = LEGAL_DOCS[id];
            const current = acceptances.find((a) => a.document === id && a.version === doc.version);
            return (
              <li key={id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-ink">{doc.title}</p>
                  <p className="text-xs text-ink-faint">
                    {current ? (
                      <>
                        Accepted{" "}
                        <time dateTime={current.accepted_at} suppressHydrationWarning>
                          {acceptedFormat.format(new Date(current.accepted_at))}
                        </time>{" "}
                        · version {doc.version}
                      </>
                    ) : (
                      `Version ${doc.version}`
                    )}
                  </p>
                </div>
                <Link
                  href={doc.href}
                  target="_blank"
                  className="text-sm font-semibold text-accent underline-offset-2 hover:underline"
                >
                  View
                </Link>
              </li>
            );
          })}
          <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
            <p className="font-medium text-ink">Legal notice</p>
            <Link
              href="/imprint"
              target="_blank"
              className="text-sm font-semibold text-accent underline-offset-2 hover:underline"
            >
              View
            </Link>
          </li>
        </ul>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <a href="/api/account/export" className="btn btn-secondary" download>
            Download my data
          </a>
          <p className="text-xs leading-relaxed text-ink-faint">
            A JSON file with your account, handwriting samples, pages and consent records.
          </p>
        </div>
      </section>

      <section className="panel space-y-4 border-danger/25 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-md">
            <h2 className="font-display text-2xl text-ink">Delete account</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              Permanently removes your login, handwriting, preferences, uploads and generated pages. This cannot be
              undone — download your data first if you want a copy.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary shrink-0 !border-danger/40 !text-danger hover:!bg-[#f8eeec]"
            onClick={() => {
              setDeleteError(null);
              setDeleteOpen(true);
            }}
          >
            Delete account…
          </button>
        </div>
      </section>

      <Modal
        open={passwordOpen}
        onClose={closePassword}
        title="Change password"
        description="Enter your current password, then choose a new one with at least 8 characters."
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={closePassword} disabled={passwordBusy}>
              Cancel
            </button>
            <button
              type="submit"
              form="change-password-form"
              className="btn btn-primary"
              disabled={passwordBusy}
            >
              {passwordBusy ? "Saving…" : "Update password"}
            </button>
          </div>
        }
      >
        <form id="change-password-form" className="space-y-3" onSubmit={onChangePassword} noValidate>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-muted">Current password</span>
            <input
              className="field"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-muted">New password</span>
            <input
              className="field"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-muted">Confirm new password</span>
            <input
              className="field"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </label>
          {passwordError ? (
            <Alert tone="error" title="Couldn’t update password">
              {passwordError}
            </Alert>
          ) : null}
        </form>
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={closeDelete}
        tone="danger"
        title="Delete account?"
        description={
          <>
            This permanently deletes <span className="font-medium text-ink">{email}</span> and all handwriting data.
            There is no recovery.
          </>
        }
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={closeDelete} disabled={deleteBusy}>
              Keep account
            </button>
            <button
              type="submit"
              form="delete-account-form"
              className="btn btn-primary !bg-danger hover:!opacity-90"
              disabled={deleteBusy}
            >
              {deleteBusy ? "Deleting…" : "Delete forever"}
            </button>
          </div>
        }
      >
        <form id="delete-account-form" className="space-y-3" onSubmit={onDeleteAccount} noValidate>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-muted">Password</span>
            <input
              className="field"
              type="password"
              autoComplete="current-password"
              required
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-muted">
              Type <span className="font-semibold text-ink">DELETE</span> to confirm
            </span>
            <input
              className="field"
              type="text"
              autoComplete="off"
              required
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              placeholder="DELETE"
            />
          </label>
          {deleteError ? (
            <Alert tone="error" title="Account not deleted">
              {deleteError}
            </Alert>
          ) : null}
        </form>
      </Modal>
    </div>
  );
}
