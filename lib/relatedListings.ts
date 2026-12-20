import { listingMediaPolicy } from "./listingMediaPolicy.ts";
import { CATEGORIES, matchProductCategory } from "../constants/categories.ts";
import type { Product } from "../hooks/ProductsContext";
import { resolveStoreLink } from "./storeLink.ts";
import { normalizeSearchQuery } from "./searchRanking.ts";
import { isPrivateStagingListingPhoto } from "./stagingListingPhotos.ts";
import { publicPhotoPostCaption } from "./photoPostCaption.ts";

function isLimited(product: Product) {
  return listingMediaPolicy(product.moderation) !== "visible";
}

// A related row may still be a useful text link. Only attach a thumbnail
// when its already-visible listing has a public, non-pending photo.
export function relatedPhotoPreview(item: Pick<Product, "image_url" | "moderation">): string | null {
  const status = item.moderation?.status;
  if (listingMediaPolicy(item.moderation) !== "visible" || (status && status !== "approved")) return null;
  const uri = item.image_url?.trim();
  if (!uri || isPrivateStagingListingPhoto(uri)) return null;
  try {
    const parsed = new URL(uri);
    const safeTransport = parsed.protocol === "https:" ||
      (parsed.protocol === "http:" && ["127.0.0.1", "localhost"].includes(parsed.hostname));
    return safeTransport && !parsed.username && !parsed.password ? parsed.href : null;
  } catch {
    return null;
  }
}

// Keep the related-row story short and only link it to the same public photo.
export function relatedPhotoStory(item: Pick<Product, "image_url" | "moderation" | "caption">, enabled: boolean): string | null {
  if (!enabled || !relatedPhotoPreview(item)) return null;
  const caption = publicPhotoPostCaption(item)?.replace(/\s+/g, " ").trim();
  if (!caption) return null;
  const chars = Array.from(caption);
  if (chars.length <= 104) return caption;
  const start = chars.slice(0, 103).join("");
  const boundary = start.lastIndexOf(" ");
  return `${boundary >= 80 ? start.slice(0, boundary) : start}…`;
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
