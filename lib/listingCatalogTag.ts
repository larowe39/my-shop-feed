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
