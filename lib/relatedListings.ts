import { listingMediaPolicy } from "./listingMediaPolicy.ts";
import { CATEGORIES, matchProductCategory } from "../constants/categories.ts";
import type { Product } from "../hooks/ProductsContext";
import { resolveStoreLink } from "./storeLink.ts";
import { normalizeSearchQuery } from "./searchRanking.ts";

function isLimited(product: Product) {
  return listingMediaPolicy(product.moderation) !== "visible";
}

const campaignKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];

// Reposts may lack catalog IDs. Require the same title and destination;
// multiple distinct products may legitimately share a seller’s shop URL.
// Only the comparison ignores campaign tags; the actual store link is unchanged.
function repostKey(product: Product): string | null {
  const title = normalizeSearchQuery(product.title);
  const destination = resolveStoreLink(product.url);
  if (!title || !destination) return null;
  for (const tag of campaignKeys) {
    if (destination.searchParams.has(tag)) destination.searchParams.delete(tag);
  }
  return JSON.stringify([title, destination.href]);
}

// The caller supplies the existing visibility-filtered catalog. This
// recommendation never fetches listings or expands seller visibility.
export function relatedListings(anchor: Product, visible: Product[]): Product[] {
  if (isLimited(anchor)) return [];
  const category = normalizeSearchQuery(anchor.category);
  const brand = normalizeSearchQuery(anchor.brand);
  const departments = CATEGORIES.filter(({ id }) => matchProductCategory(anchor.category, id));
  const anchorWords = new Set(normalizeSearchQuery(anchor.title).split(" ").filter((word) => word.length >= 4));

  const scored = visible.flatMap((product, index) => {
    if (product.id === anchor.id || isLimited(product) ||
        (anchor.catalog_product_id && product.catalog_product_id === anchor.catalog_product_id)) return [];
    const sameCategory = !!category && normalizeSearchQuery(product.category) === category;
    const sameDepartment = departments.some(({ id }) => matchProductCategory(product.category, id));
    const sameBrand = !!brand && normalizeSearchQuery(product.brand) === brand;
    if (!sameCategory && !sameDepartment && !sameBrand) return [];
    const overlap = new Set(normalizeSearchQuery(product.title).split(" ").filter((word) => anchorWords.has(word)));
    const score = (sameCategory ? 32 : sameDepartment ? 16 : 0) + (sameBrand ? 8 : 0) + Math.min(overlap.size, 4);
    return [{ product, index, score }];
  }).sort((left, right) => right.score - left.score || left.index - right.index);

  const seenIds = new Set<string>();
  const seenCatalog = new Set<string>();
  const anchorKey = repostKey(anchor);
  const seenDestinations = new Set<string>(anchorKey ? [anchorKey] : []);
  const results: Product[] = [];
  for (const { product } of scored) {
    if (seenIds.has(product.id) || (product.catalog_product_id && seenCatalog.has(product.catalog_product_id))) continue;
    const destination = repostKey(product);
    if (destination && seenDestinations.has(destination)) continue;
    if (destination) seenDestinations.add(destination);
    seenIds.add(product.id);
    if (product.catalog_product_id) seenCatalog.add(product.catalog_product_id);
    results.push(product);
    if (results.length === 3) break;
  }
  return results;
}
