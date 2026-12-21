type PhotoScanPhase = "pending" | "unreadable" | "too-large" | "ambiguous" | "decoded" | "index-read" | "index-result";
type CatalogOutcome = "match" | "missing" | "ambiguous" | "unavailable" | "partial";

const statements = {
  match: "Product suggestion ready. Review it before adding it to your post.",
  partial: "Some catalog matches couldn’t be checked. Review a match or retry.",
  missing: "No catalog match. Search by name or leave the product blank.",
  ambiguous: "More than one catalog product matches. Choose a brand to narrow the search.",
  unavailable: "The product catalog couldn’t be checked. Retry or search by name.",
};

export const BARCODE_SIZE_GUIDANCE = "This photo is too large to check for a barcode. Choose a smaller close-up or enter the details yourself.";

export function photoSuggestionAnnouncement({
  phase, catalog, current, foreground,
}: {
  phase?: PhotoScanPhase;
  catalog?: CatalogOutcome;
  current: boolean;
  foreground: boolean;
}): string | null {
  if (!current || !foreground) return null;
  if (phase === "too-large") return BARCODE_SIZE_GUIDANCE;
  if (phase === "unreadable") return "No readable product barcode found. You can enter product details yourself.";
  if (phase === "ambiguous") return "More than one product barcode was found. Try a photo with one barcode.";
  if ((phase === "decoded" || phase === "index-result") && catalog) return statements[catalog];
  return null;
}
