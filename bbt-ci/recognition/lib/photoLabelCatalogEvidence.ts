import type { VerifiedProduct } from "./photoSuggestionReview.ts";

export type LabelObservation = Readonly<{ text: string; confidence: number }>;
export type LabelBrand = Readonly<{ key: string; name: string; aliases?: readonly string[] }>;
export type LabelProduct = Readonly<{
  key: string; brandKey: string; name: string; category: string; models: readonly string[];
  /** An independently verified, complete brand + product phrase on the physical label. */
  verifiedPrintedNames?: readonly string[];
}>;

export type PhotoLabelEvidence = Readonly<{
  brand?: { key: string; name: string; matchedBrand: string };
  product?: VerifiedProduct & { name: string };
}>;

function label(value: string): string {
  if (value.length > 160) return "";
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// Candidates are pre-scoped canonical catalog rows, not arbitrary recognition
// output. OCR strings stay in memory and are never returned or put in captions.
export function photoLabelCatalogEvidence(
  observations: readonly LabelObservation[],
  brands: readonly LabelBrand[],
  products: readonly LabelProduct[],
): PhotoLabelEvidence {
  if(observations.length>32||brands.length>64||products.length>256||
     brands.some(brand=>(brand.aliases?.length??0)>8)||products.some(product=>product.models.length>8||(product.verifiedPrintedNames?.length??0)>8))return {};
  const lines = new Set(observations.flatMap(({ text, confidence }) => {
    const normalized = Number.isFinite(confidence) && confidence >= 0.85 && confidence <= 1 ? label(text) : "";
    return normalized ? [normalized] : [];
  }));
  if (!lines.size || brands.length > 64 || products.length > 256) return {};
  const brandMatches = new Map<string, LabelBrand>();
  const productsForBrand = new Map<string, Map<string, LabelProduct>>();
  for (const brand of brands) {
    const names = [brand.name, ...(brand.aliases ?? []).slice(0, 8)].map(label).filter((value) => value.length >= 2);
    const hasBrandLine = names.some((name) => lines.has(name));
    if (hasBrandLine) brandMatches.set(brand.key, brand);
    for (const product of products) {
      if (product.brandKey !== brand.key) continue;
      const models = product.models.slice(0, 8).map(label)
        .filter((value) => value.length >= 4 && /\p{N}/u.test(value));
      const matchedModel = models.some((model) => (hasBrandLine && lines.has(model)) ||
        names.some((name) => lines.has(name + " " + model)));
      // Only trusted catalog aliases qualify. A generic product phrase, partial
      // label, or nearby line is not enough without the full brand and label.
      const matchedPrintedName = (product.verifiedPrintedNames ?? []).slice(0, 8)
        .map(label).some((full) => lines.has(full) && names.some((name) => {
          if (!full.startsWith(name + " ")) return false;
          const descriptor = full.slice(name.length + 1);
          return descriptor.length >= 6 && descriptor.split(" ").length >= 2;
        }));
      if (!matchedModel && !matchedPrintedName) continue;
      brandMatches.set(brand.key, brand);
      const matches = productsForBrand.get(brand.key) ?? new Map();
      matches.set(product.key, product);
      productsForBrand.set(brand.key, matches);
    }
  }
  if (brandMatches.size !== 1) return {};
  const found = [...brandMatches.values()][0];
  const brand = { key: found.key, name: found.name, matchedBrand: found.name };
  const productsFound = productsForBrand.get(found.key);
  if (productsFound?.size !== 1) return { brand };
  const product = [...productsFound.values()][0];
  return { brand, product: { key: product.key, name: product.name, brandKey: found.key,
    matchedModel: product.name, category: product.category } };
}
