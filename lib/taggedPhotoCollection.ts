import { validCatalogTagId } from "./taggedProductLabel.ts";

export function exactTaggedPhotos<T extends { id: string; catalog_product_id?: string | null }>(
  candidates: readonly T[], tagId: string, excludedId?: string,
): T[] {
  if (!validCatalogTagId(tagId)) return [];
  const seen = new Set<string>();
  return candidates.filter((p) => {
    if (p.catalog_product_id !== tagId || p.id === excludedId || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
}
