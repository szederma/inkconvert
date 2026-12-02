/** Public HTTPS origin used in confirmation emails (works on phones, not only localhost). */
export const PUBLIC_APP_ORIGIN =
  (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "https://inkconvert.vercel.app").replace(
    /\/$/,
    "",
  );

/** Origin for email confirmation / recovery links — always the public app, so any device can open them. */
export function emailLinkOrigin(_requestOrigin?: string) {
  return PUBLIC_APP_ORIGIN;
}

export function authCallbackUrl(next = "/onboarding") {
  return `${PUBLIC_APP_ORIGIN}/auth/callback?next=${encodeURIComponent(next)}`;
}
