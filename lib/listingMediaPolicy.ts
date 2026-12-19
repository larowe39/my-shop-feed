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
