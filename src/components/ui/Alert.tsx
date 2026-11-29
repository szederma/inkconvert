"use client";

type AlertTone = "error" | "success" | "info" | "warning";

const styles: Record<AlertTone, string> = {
  error: "border-danger/40 border-l-[3px] border-l-danger bg-[#f8eeec] text-danger",
  success: "border-ok/30 border-l-[3px] border-l-ok bg-[#eef5f0] text-ok",
  info: "border-accent/25 border-l-[3px] border-l-accent bg-accent-soft/70 text-ink",
  warning: "border-[#c4a35a]/40 border-l-[3px] border-l-[#c4a35a] bg-[#f7f1e3] text-[#6b5420]",
};

export function Alert({
  tone = "info",
  title,
  children,
  className = "",
}: {
  tone?: AlertTone;
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      aria-live={tone === "error" ? "assertive" : "polite"}
      className={`rounded-[10px] border px-3.5 py-3 text-sm leading-relaxed shadow-[0_1px_0_rgba(28,26,23,0.04)] ${styles[tone]} ${className}`}
    >
      {title ? <p className="font-semibold tracking-tight">{title}</p> : null}
      <div className={title ? "mt-1" : undefined}>{children}</div>
    </div>
  );
}

/** Map technical failures to short, user-facing copy. */
export function friendlyError(input: unknown, fallback = "Something went wrong. Please try again."): string {
  const raw =
    typeof input === "string"
      ? input
      : input && typeof input === "object" && "message" in input
        ? String((input as { message?: unknown }).message ?? "")
        : "";

  const msg = raw.trim();
  if (!msg) return fallback;

  const lower = msg.toLowerCase();
  if (
    lower.includes("couldn’t reach the login service") ||
    lower.includes("could not reach the login service")
  ) {
    return "Couldn’t reach the login service. Check your connection and try again in a moment.";
  }
  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("network error") ||
    lower.includes("load failed") ||
    lower.includes("fetch failed") ||
    lower.includes("enotfound")
  ) {
    return "Couldn’t reach the app. If you’re on a phone, open it with your computer’s Wi‑Fi address (not localhost), then try again.";
  }
  if (lower.includes("invalid login") || lower.includes("wrong email or password") || lower.includes("invalid credentials")) {
    return "Wrong email or password.";
  }
  if (lower.includes("email not confirmed") || lower.includes("confirm your email")) {
    return "Confirm your email first. Open the link we sent, or enter the code on the confirm page.";
  }
  if (lower.includes("user already registered") || lower.includes("already been registered")) {
    return "An account with this email already exists. Try logging in instead.";
  }
  if (lower.includes("password") && lower.includes("least")) {
    return "Password is too short. Use at least 8 characters.";
  }
  if (
    lower.includes("unauthorized") ||
    lower.includes("jwt") ||
    lower.includes("session expired") ||
    lower.includes("not authenticated")
  ) {
    return "Your session expired. Please log in again.";
  }
  if (lower.includes("handwriting setup") || lower.includes("finish handwriting")) {
    return "Finish handwriting setup before generating notes.";
  }
  if (lower.includes("upload a .goodnotes") || lower.includes("not pdf")) {
    return "Please upload a .goodnotes file (not a PDF or screenshot).";
  }
  if (lower.includes("hand not found") || lower.includes("handwriting profile")) {
    return "That handwriting profile wasn’t found. Refresh the page and try again.";
  }
  if (lower.includes("no glyphs") || lower.includes("no samples")) {
    return "No handwriting samples yet. Fill the character sheet and upload it first.";
  }
  if (lower.includes("text required") || lower.includes("enter some text")) {
    return "Enter some text before generating.";
  }
  if (lower.includes("preview failed") || lower.includes("couldn’t update the preview")) {
    return "Couldn’t update the preview. Check your connection and try again.";
  }
  if (lower.includes("generate failed") || lower.includes("couldn’t generate")) {
    return "Couldn’t generate your notebook. Please try again.";
  }
  if (lower.includes("sheet") && (lower.includes("build") || lower.includes("download") || lower.includes("generate"))) {
    return "Couldn’t download the character sheet. Please try again.";
  }
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many attempts. Wait a moment and try again.";
  }
  if (lower.includes("storage") || lower.includes("bucket")) {
    return "Couldn’t save that file. Check your connection and try again.";
  }
  if (lower.includes("timeout") || lower.includes("timed out") || lower.includes("aborted")) {
    return "That took too long. Please try again.";
  }
  if (lower.includes("500") || lower.includes("internal server")) {
    return "The server hit a problem. Please try again in a moment.";
  }

  // Keep message if it's already short and readable; otherwise fallback.
  if (msg.length <= 180 && !lower.includes("stack") && !lower.includes("exception") && !lower.includes("at object.")) {
    return msg;
  }
  return fallback;
}

/** Read a JSON `{ error }` body from a failed fetch Response. */
export async function errorFromResponse(
  res: Response,
  fallback = "Something went wrong. Please try again.",
): Promise<string> {
  let data: { error?: unknown; message?: unknown } = {};
  try {
    data = await res.json();
  } catch {
    /* non-JSON body */
  }
  const raw = data.error ?? data.message;
  if (raw != null && String(raw).trim()) return friendlyError(raw, fallback);
  if (res.status === 401 || res.status === 403) {
    return friendlyError("Unauthorized", fallback);
  }
  if (res.status >= 500) {
    return "The server hit a problem. Please try again in a moment.";
  }
  if (res.status === 404) {
    return "That wasn’t found. Refresh and try again.";
  }
  return fallback;
}
