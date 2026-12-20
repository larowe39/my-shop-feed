import { sortListingsByPrice, type ListingPriceOrder } from "./listingPrice.ts";
import { CATEGORIES, matchProductCategory } from "../constants/categories.ts";
import type { Product } from "../hooks/ProductsContext";
import { normalizeSearchQuery, prepareProductSearchGroups } from "./searchRanking.ts";

export const ALL_SAVED_CATEGORIES = "all";

export function savedCollectionCategories(saved: Product[], selected = ALL_SAVED_CATEGORIES) {
  return CATEGORIES.filter((category) =>
    category.id === selected || saved.some((product) => matchProductCategory(product.category, category.id))
  ).map(({ id, name }) => ({ id, name }));
}

// Call with already-visible saved listings, not the full catalog. Filtering
// neither widens visibility nor changes which products are saved.
export function prepareSavedCollectionFilter(saved: Product[], category: string,
  { includeApprovedCaptions = false } = {}) {
  const scoped = category === ALL_SAVED_CATEGORIES
    ? saved
    : saved.filter((product) => matchProductCategory(product.category, category));
  const rank = prepareProductSearchGroups(scoped, { includeApprovedCaptions });
  return (query: string) => normalizeSearchQuery(query) ? rank(query).ranked : scoped;
}

export function filterSavedCollection(saved: Product[], query: string, category: string,
  options?: { includeApprovedCaptions?: boolean }) {
  return prepareSavedCollectionFilter(saved, category, options)(query);
}

/** The bookmark order, not the catalog listing order, drives Saved. */
export function orderSavedProducts<P extends { id: string }>(products: readonly P[], savedIds: readonly string[]): P[] {
  const visible = new Map(products.map((product) => [product.id, product]));
  return [...new Set(savedIds)].flatMap((id) => {
    const product = visible.get(id);
    return product ? [product] : [];
  });
}

export type SavedSort = "recent" | ListingPriceOrder;

export function sortSavedMatches<P extends Pick<Product, "price">>(matches: P[], sort: SavedSort): P[] {
  return sort === "recent" ? matches : sortListingsByPrice(matches, sort);
}
