import type { Product, SellerProfile } from "../hooks/ProductsContext";

const SUGGESTION_LIMIT = 6;

// Use the visible catalog's order rather than the profile batch's unrelated order.
export function suggestUnfollowedSellers(
  products: readonly Pick<Product, "user_id">[],
  profiles: Readonly<Record<string, SellerProfile>>,
  currentViewer: string | null | undefined,
  followedIds: readonly string[],
): SellerProfile[] {
  const seen = new Set(followedIds);
  if (currentViewer) seen.add(currentViewer);
  const result: SellerProfile[] = [];
  for (const { user_id: sellerId } of products) {
    if (!sellerId || seen.has(sellerId)) continue;
    seen.add(sellerId);
    const profile = profiles[sellerId];
    if (!profile || profile.user_id !== sellerId) continue;
    result.push(profile);
    if (result.length === SUGGESTION_LIMIT) break;
  }
  return result;
}

// Match brand pages' grouping rule. Case variants share a destination;
// preserve punctuation and accents because those still identify distinct pages.
export function visibleBrandNames(products: readonly { brand?: string | null }[]): string[] {
  const byKey = new Map<string, string>();
  for (const { brand } of products) {
    const label = typeof brand === "string" ? brand.trim() : "";
    const key = label.toLowerCase();
    if (key && !byKey.has(key)) byKey.set(key, label);
  }
  return [...byKey.values()];
}
