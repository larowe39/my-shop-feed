export const RESTORED_PUBLISH_NOTICE =
  "An earlier publish on this device was not confirmed. Check your posts before trying again.";
export const UNLOCK_PUBLISH_NOTICE =
  "The earlier attempt could still publish. If you send this draft again, you might create two posts. This choice only turns Publish back on.";

type ReviewState = { restored: boolean; retryPrompt: boolean };

export function nextPublishReviewAnnouncement(
  previous: ReviewState, current: ReviewState, visibleInForeground: boolean,
): string | null {
  if (!visibleInForeground) return null;
  // Prefer the actual choice if both states change together. Closing
  // a prompt must not repeat the underlying restored reminder.
  if (current.retryPrompt) {
    return previous.retryPrompt ? null : "Allow publishing again? " + UNLOCK_PUBLISH_NOTICE;
  }
  if (current.restored && !previous.restored) return RESTORED_PUBLISH_NOTICE;
  return null;
}
