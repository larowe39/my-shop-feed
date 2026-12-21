type AuthAttempt = "signin" | "signup";

export function authAttemptFeedback(mode: AuthAttempt, error: unknown): string {
  const detail = typeof error === "object" && error !== null
    ? error as { code?: unknown; name?: unknown; status?: unknown }
    : {};
  if (mode === "signup" && detail.code === "signup_disabled") {
    return "New accounts aren’t enabled here. Sign in with an existing account or ask the preview owner for access.";
  }
  if (detail.code === "over_request_rate_limit" || detail.code === "over_email_send_rate_limit" || detail.status === 429) {
    return "Too many attempts. Wait a few minutes before trying again.";
  }
  if (detail.name === "AuthRetryableFetchError" || detail.status === 0 ||
      (typeof detail.status === "number" && detail.status >= 500 && detail.status < 600)) {
    return "PENCHANT couldn’t reach the sign-in service. Check your connection or try again shortly.";
  }
  // Do not distinguish unknown accounts from bad credentials or display a raw server message.
  return mode === "signin"
    ? "Couldn’t sign in. Check your email and password, then try again."
    : "Couldn’t create your account. Check your information and try again.";
}
