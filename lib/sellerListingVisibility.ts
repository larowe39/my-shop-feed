export type SellerBlockStatus = "signed_out" | "loading" | "ready" | "error";

export function canShowSellerListing(
  sellerId: string | null | undefined,
  viewerId: string | null,
  status: SellerBlockStatus,
  blockedSellerIds: ReadonlySet<string>,
): boolean {
  // Owner/non-seller cards are unaffected. While signed-in privacy state is
  // unknown, do not flash someone else's listings before checks finish.
  if (!sellerId || sellerId === viewerId || status === "signed_out") return true;
  return status === "ready" && !blockedSellerIds.has(sellerId);
}
