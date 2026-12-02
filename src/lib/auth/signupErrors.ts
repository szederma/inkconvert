/** Machine codes for signup failures — UI routes by these, not by parsing copy. */
export type SignupErrorCode =
  | "signups_closed"
  | "invite_required"
  | "invite_invalid"
  | "invite_revoked"
  | "invite_expired"
  | "invite_exhausted"
  | "invite_check_failed"
  | "email_required"
  | "email_invalid"
  | "email_taken"
  | "password_required"
  | "password_short"
  | "password_mismatch"
  | "terms_required"
  | "signup_failed";

export function inviteRpcToSignupCode(rpcError: string | undefined): SignupErrorCode {
  switch (rpcError) {
    case "revoked":
      return "invite_revoked";
    case "expired":
      return "invite_expired";
    case "exhausted":
      return "invite_exhausted";
    case "invalid":
    default:
      return "invite_invalid";
  }
}

export function isInviteSignupError(code: string | undefined) {
  return (
    code === "invite_required" ||
    code === "invite_invalid" ||
    code === "invite_revoked" ||
    code === "invite_expired" ||
    code === "invite_exhausted" ||
    code === "invite_check_failed"
  );
}

export function isAccountSignupError(code: string | undefined) {
  return (
    code === "email_required" ||
    code === "email_invalid" ||
    code === "email_taken" ||
    code === "password_required" ||
    code === "password_short" ||
    code === "password_mismatch"
  );
}
