/** Public marketing + auth entry points (guests allowed). */
export const PUBLIC_PATHS = new Set([
  "/",
  "/login",
  "/signup",
  "/forgot-password",
  "/verify-email",
  "/terms",
  "/privacy",
  "/imprint",
]);

export function isAuthEntryPath(path: string) {
  return path === "/login" || path === "/signup" || path === "/verify-email";
}

export function isPublicPath(path: string) {
  if (PUBLIC_PATHS.has(path)) return true;
  if (path.startsWith("/auth/")) return true;
  return false;
}

export function isPublicApiPath(path: string) {
  return (
    path === "/api/sheet" ||
    path === "/api/auth/login" ||
    path === "/api/auth/signup" ||
    path === "/api/auth/invite/check" ||
    path === "/api/auth/verify-email" ||
    path === "/api/auth/confirmation-status" ||
    path === "/api/auth/resend-confirmation" ||
    path === "/api/auth/me"
  );
}

/** Safe in-app redirect after login (blocks open redirects). */
export function safeNextPath(path: string | null | undefined, fallback = "/onboarding") {
  if (!path || !path.startsWith("/") || path.startsWith("//")) return fallback;
  if (isAuthEntryPath(path) || path === "/" || path === "/accept-terms") return fallback;
  return path;
}
