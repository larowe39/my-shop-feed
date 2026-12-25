export type ListingModerationFields = {
  status?: string | null;
  is_hidden?: boolean | null;
  is_blurred?: boolean | null;
} | null | undefined;

export function listingMediaPolicy(moderation: ListingModerationFields): "hidden" | "covered" | "visible" {
  if (moderation?.is_hidden || moderation?.status === "hidden") return "hidden";
  if (moderation?.is_blurred || moderation?.status === "blurred") return "covered";
  return "visible";
}


// The author's photo-review result is not a guarantee of guest reachability.
export function authorPhotoReviewNotice(moderation: ListingModerationFields): string | null {
  const policy = listingMediaPolicy(moderation);
  if (policy === "hidden") return "This photo is hidden from viewers.";
  if (policy === "covered") return "This photo is covered for viewers.";
  if (moderation?.status === "pending") return "Photo review is pending.";
  if (moderation?.status === "approved") return null;
  return "Photo review status isn’t available.";
}
