/**
 * New accounts require a valid invite code (see `/admin/invites`).
 * Flip to `false` only for a hard freeze that blocks even invited signups.
 */
export const SIGNUPS_ENABLED = true;

export const SIGNUPS_CLOSED_MESSAGE =
  "InkConvert isn’t open for new accounts right now. If you already have access, log in with your existing account.";

export const INVITE_REQUIRED_MESSAGE =
  "InkConvert is invite-only. Enter a valid invite code to create your account.";
