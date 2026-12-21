import { normalizeCatalogText } from "./catalogMatching.ts";
import type { UploadProduct } from "./uploadCatalog.ts";

export type StarterCatalogReview =
  | { state: "incomplete" | "missing" | "multiple" }
  | { state: "match"; product: UploadProduct };

const key = (value: string | null) => normalizeCatalogText(value?.normalize("NFKD").replace(/\p{M}/gu, ""));

export function reviewStarterCatalogRows(
  starter: UploadProduct,
  rows: readonly UploadProduct[],
  complete: boolean,
): StarterCatalogReview {
  // A partial index cannot rule out a second matching product. Keep the
  // category-only choice until the creator gets a complete, unique result.
  if (!complete) return { state: "incomplete" };
  const expectedName = key(starter.name);
  const expectedModel = key(starter.model);
  const specificModel = expectedModel && expectedModel !== expectedName;
  if (!expectedName || starter.id) return { state: "missing" };
  const matches = new Map<string, UploadProduct>();
  for (const row of rows) {
    if (!row.id) continue;
    if (expectedName !== key(row.name) && (!expectedModel || expectedModel !== key(row.model))) continue;
    if (specificModel && key(row.model) !== expectedModel) continue;
    // Ambiguity is calculated before consulting category. A missing or
    // contradictory department must not let one of two exact names win.
    matches.set(row.id, row);
  }
  if (matches.size > 1) return { state: "multiple" };
  const match = matches.values().next().value;
  if (!match || (starter.category && match.category && starter.category !== match.category)) return { state: "missing" };
  return { state: "match", product: { ...match, category: match.category ?? starter.category } };
}
