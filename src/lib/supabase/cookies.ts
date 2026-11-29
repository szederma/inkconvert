import type { CookieOptions } from "@supabase/ssr";

/** Cookie options that work on http://LAN-IP (phones) as well as localhost. */
export function lanSafeCookieOptions(
  options?: Partial<CookieOptions>,
): CookieOptions {
  return {
    ...options,
    path: options?.path ?? "/",
    sameSite: options?.sameSite ?? "lax",
    // Never Secure on plain HTTP — phones on 192.168.x.x would drop the session.
    secure: false,
  };
}
