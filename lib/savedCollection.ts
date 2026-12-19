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

export type SavedSort = "recent" | "price_low" | "price_high";

function savedDisplayPrice(value: string | number | null | undefined): number | null {
  const raw = value == null ? "" : String(value).trim();
  if (!/^\$?\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw)) return null;
  const numeric = Number(raw.replace(/[$,\s]/g, ""));
  return Number.isFinite(numeric) ? numeric : null;
}

export function sortSavedMatches<P extends Pick<Product, "price">>(matches: P[], sort: SavedSort): P[] {
  if (sort === "recent") return matches;
  const direction = sort === "price_low" ? 1 : -1;
  return matches.map((row, index) => ({ row, index, price: savedDisplayPrice(row.price) }))
    .sort((a, b) => {
      if (a.price === null || b.price === null) {
        if (a.price === b.price) return a.index - b.index;
        return a.price === null ? 1 : -1;
      }
      return (a.price - b.price) * direction || a.index - b.index;
    }).map(({ row }) => row);
}
