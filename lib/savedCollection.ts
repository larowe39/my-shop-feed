import { CATEGORIES, matchProductCategory } from "../constants/categories.ts";
import type { Product } from "../hooks/ProductsContext";
import { normalizeSearchQuery, rankSearchProducts } from "./searchRanking.ts";

export const ALL_SAVED_CATEGORIES = "all";

export function savedCollectionCategories(saved: Product[]) {
  return CATEGORIES.filter((category) =>
    saved.some((product) => matchProductCategory(product.category, category.id))
  ).map(({ id, name }) => ({ id, name }));
}

// Call with already-visible saved listings, not the full catalog. Filtering
// neither widens visibility nor changes which products are saved.
export function filterSavedCollection(saved: Product[], query: string, category: string) {
  const scoped = category === ALL_SAVED_CATEGORIES
    ? saved
    : saved.filter((product) => matchProductCategory(product.category, category));
  const normalized = normalizeSearchQuery(query);
  return normalized ? rankSearchProducts(scoped, normalized) : scoped;
}

/** The bookmark order, not the catalog listing order, drives Saved. */
export function orderSavedProducts<P extends { id: string }>(products: readonly P[], savedIds: readonly string[]): P[] {
  const visible = new Map(products.map((product) => [product.id, product]));
  return [...new Set(savedIds)].flatMap((id) => {
    const product = visible.get(id);
    return product ? [product] : [];
  });
}
