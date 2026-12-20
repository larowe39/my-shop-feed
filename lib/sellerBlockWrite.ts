import { catalogReadWithDeadline } from "./catalogReadDeadline.ts";

export const SELLER_BLOCK_WRITE_DEADLINE_MS = 5_000;
const definitelyRejected = new Set(["42501", "23503", "23514", "22P02"]);
export type SellerBlockWriteResult = "updated" | "error" | "unconfirmed";

type WriteReply = { error: { code?: string } | null };

export async function confirmSellerBlockWrite(
  blocked: boolean,
  write: (signal: AbortSignal) => PromiseLike<WriteReply>,
  timeout = SELLER_BLOCK_WRITE_DEADLINE_MS,
): Promise<SellerBlockWriteResult> {
  try {
    const { error } = await catalogReadWithDeadline(write, timeout);
    if (!error || (blocked && error.code === "23505")) return "updated";
    if (error.code && definitelyRejected.has(error.code)) return "error";
  } catch {
    // A server may have committed before the response was lost.
  }
  return "unconfirmed";
}
