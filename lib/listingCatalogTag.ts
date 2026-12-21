type Tag = { catalog_product_id?: string | null; catalog_variant_id?: string | null };

export function listingCatalogTagKey(tag: Tag): string | null {
  const product = tag.catalog_product_id ?? null;
  const variant = tag.catalog_variant_id ?? null;
  return product || variant ? JSON.stringify([product, variant]) : null;
}

const brandIdentity = (brand: string) => brand.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export const changedTagBrand = (before: string, after: string) => brandIdentity(before) !== brandIdentity(after);

export function listingTagRemoval(tag: Tag, requested: string | null) {
  const current = listingCatalogTagKey(tag);
  if (!current || !requested) return { state: "unchanged" } as const;
  if (current !== requested) return { state: "tag-changed" } as const;
  return { state: "remove", patch: { catalog_product_id: null, catalog_variant_id: null } } as const;
}

export type CatalogTagChoice = { id: string; name: string; brand: string; category: string | null };
const catalogId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function catalogTagChoice(
  brand: { name: string } | null,
  product: { id: string | null; name: string; category: string | null } | null,
): CatalogTagChoice | null {
  if (!brand?.name.trim() || !product?.id || !catalogId.test(product.id) || !product.name.trim()) return null;
  return { id: product.id, name: product.name.trim(), brand: brand.name.trim(), category: product.category };
}

export function listingTagAttachment(tag: Tag, choice: CatalogTagChoice | null) {
  if (!choice) return { state: "unchanged" } as const;
  if (tag.catalog_product_id === choice.id && !tag.catalog_variant_id) return { state: "unchanged" } as const;
  if (listingCatalogTagKey(tag)) return { state: "tag-changed" } as const;
  return { state: "attach", patch: { catalog_product_id: choice.id, catalog_variant_id: null } } as const;
}
