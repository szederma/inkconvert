/** Sole InkConvert admin — invite management and gated ops. */
export const ADMIN_EMAIL = "matyas.szederkenyi@gmail.com";

export function normalizeEmail(email: string | null | undefined) {
  return String(email ?? "")
    .trim()
    .toLowerCase();
}

export function isAdminEmail(email: string | null | undefined) {
  return normalizeEmail(email) === ADMIN_EMAIL;
}
