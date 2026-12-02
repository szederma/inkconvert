/** Alphabet without ambiguous 0/O/1/I for readable invite codes. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomChunk(length: number) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length]!;
  }
  return out;
}

/** Human-friendly invite code, e.g. INK-7K3M-9Q2P */
export function generateInviteCode() {
  return `INK-${randomChunk(4)}-${randomChunk(4)}`;
}

export function normalizeInviteCode(raw: string) {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/–|—/g, "-");
}

export type InviteStatus = "active" | "exhausted" | "expired" | "revoked";

export type InviteCodeRow = {
  id: string;
  code: string;
  label: string | null;
  max_uses: number;
  uses_count: number;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
  last_used_at: string | null;
};

export function inviteStatus(row: InviteCodeRow, now = Date.now()): InviteStatus {
  if (row.revoked_at) return "revoked";
  if (row.expires_at && new Date(row.expires_at).getTime() <= now) return "expired";
  if (row.uses_count >= row.max_uses) return "exhausted";
  return "active";
}

export function inviteErrorMessage(code: string | undefined) {
  switch (code) {
    case "revoked":
      return "This invite code has been revoked.";
    case "expired":
      return "This invite code has expired.";
    case "exhausted":
      return "This invite code has already been used.";
    case "invalid":
    default:
      return "That invite code isn’t valid. Check it and try again.";
  }
}
