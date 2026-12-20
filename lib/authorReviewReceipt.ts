export type AuthorReviewOutcome = "requested" | "unconfirmed";
export const AUTHOR_REVIEW_NOTICE_DEADLINE_MS = 8_000;

export async function runAuthorPhotoReview({
  isCurrentOwner, queue, request, queueFailed, requestFailed,
}: {
  isCurrentOwner: () => boolean;
  queue: () => Promise<void>;
  request: () => Promise<boolean>;
  queueFailed: (error: unknown) => void;
  requestFailed: (error: unknown) => void;
}): Promise<AuthorReviewOutcome | null> {
  if (!isCurrentOwner()) return null;
  try { await queue(); } catch (error) { queueFailed(error); }
  if (!isCurrentOwner()) return null;
  try {
    const accepted = await request();
    if (!isCurrentOwner()) return null;
    return accepted ? "requested" : "unconfirmed";
  } catch (error) {
    requestFailed(error);
    return isCurrentOwner() ? "unconfirmed" : null;
  }
}

export function applyAuthorReviewOutcome<T extends { receipt?: symbol; review?: AuthorReviewOutcome }>(
  current: T | null, receipt: symbol, outcome: AuthorReviewOutcome,
): T | null {
  return current?.receipt === receipt ? { ...current, review: outcome } : current;
}

export function expireAuthorReviewNotice<T extends { receipt?: symbol; review?: AuthorReviewOutcome }>(
  current: T | null, receipt: symbol,
): T | null {
  return current?.review ? current : applyAuthorReviewOutcome(current, receipt, "unconfirmed");
}
