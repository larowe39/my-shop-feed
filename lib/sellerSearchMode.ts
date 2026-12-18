const staging = "https://vmyxehlsuxkgfebbbzmv.supabase.co";
const trialViewerEmail = "penchant-staging-search-viewer@example.com";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function sellerSearchRpc({
  projectUrl, accentEnabled, trialEnabled, viewerId, viewerEmail, trialViewerId,
}: {
  projectUrl?: string;
  accentEnabled?: string;
  trialEnabled?: string;
  viewerId?: string;
  viewerEmail?: string;
  trialViewerId?: string;
}): "search_sellers_by_name_index_trial" | "search_sellers_by_name" | null {
  if (accentEnabled !== "1" || !viewerId ||
      ![staging, staging + "/"].includes(projectUrl ?? "")) return null;
  if (trialEnabled === "1" && viewerId === trialViewerId && uuid.test(viewerId) &&
      viewerEmail === trialViewerEmail) return "search_sellers_by_name_index_trial";
  return "search_sellers_by_name";
}
