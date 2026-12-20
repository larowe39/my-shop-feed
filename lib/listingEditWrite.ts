import { catalogReadWithDeadline } from "./catalogReadDeadline.ts";

export const LISTING_EDIT_WRITE_DEADLINE_MS = 8_000;

type EditReply<T> = { data: T | null; error: unknown; status: number };

export async function confirmListingEditWrite<T extends { id: string; user_id: string | null }>(
  readReply: (signal: AbortSignal) => PromiseLike<EditReply<T>>,
  listingId: string,
  ownerId: string,
  timeout = LISTING_EDIT_WRITE_DEADLINE_MS,
): Promise<{ outcome: "saved"; row: T } | { outcome: "changed" | "unconfirmed" }> {
  let result;
  try {
    result = await catalogReadWithDeadline(readReply, timeout);
  } catch {
    // A transport interruption or deadline cannot say whether the server
    // wrote the edit. The caller checks the actual post before any retry.
    return { outcome: "unconfirmed" };
  }
  if (result.error) {
    if (result.status === 0 || result.status === 408 || result.status >= 500) return { outcome: "unconfirmed" };
    throw result.error;
  }
  if (!result.data) return { outcome: "changed" };
  if (result.data.id !== listingId || result.data.user_id !== ownerId) return { outcome: "unconfirmed" };
  return { outcome: "saved", row: result.data };
}
