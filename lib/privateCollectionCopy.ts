export function privateCollectionStorageCopy(options: {
  web: boolean; independent: boolean; surface: "profile" | "picker";
}) {
  const place = options.web ? "in this browser tab" : "on this device";
  if (options.surface === "picker") {
    return options.independent
      ? `Collections stay ${place}. Adding a photo won’t change Saved.`
      : `Lists stay ${place}. Your existing Save stays unchanged.`;
  }
  return options.independent
    ? `Private collections stay ${place} and don’t sync.`
    : `Only saved photos can go in these lists. Lists stay ${place} and don’t sync.`;
}
