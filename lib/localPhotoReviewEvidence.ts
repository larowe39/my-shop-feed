import { catalogTradeItemForms } from "./catalogTradeItemCode.ts";
import {
  photoLabelCatalogEvidence, type LabelBrand, type LabelObservation, type LabelProduct,
  type PhotoLabelEvidence,
} from "./photoLabelCatalogEvidence.ts";
import type { PhotoSuggestion } from "./photoSuggestionReview.ts";

type ProductWithCodes = LabelProduct & Readonly<{ tradeItemCodes?: readonly string[] }>;

export type LocalPhotoReviewEvidence = PhotoLabelEvidence & Readonly<{ suggestion: PhotoSuggestion }>;

// This is a pure handoff from a future on-device reader. It does not scan,
// log, retain, or transfer a photo. Only canonical catalog values escape.
export function localPhotoReviewEvidence(
  labels: readonly LabelObservation[],
  printedCodes: readonly string[],
  brands: readonly LabelBrand[],
  products: readonly ProductWithCodes[],
): LocalPhotoReviewEvidence {
  if (brands.length > 64 || products.length > 256) return { suggestion: {} };
  const byBrand = new Map(brands.map((brand) => [brand.key, brand]));
  if (byBrand.size !== brands.length || new Set(products.map((product) => product.key)).size !== products.length) {
    return { suggestion: {} };
  }

  const labelEvidence = photoLabelCatalogEvidence(labels, brands, products);
  const codeForms = new Set(printedCodes.slice(0, 12).flatMap(catalogTradeItemForms));
  const exactCodeMatches = codeForms.size ? products.filter((product) =>
    byBrand.has(product.brandKey) && product.tradeItemCodes?.slice(0, 8).some((code) =>
      catalogTradeItemForms(code).some((form) => codeForms.has(form)))) : [];
  if (exactCodeMatches.length > 1) return { suggestion: {} };
  let evidence = labelEvidence;
  const exact = exactCodeMatches[0];
  if (exact) {
    const canonical = byBrand.get(exact.brandKey);
    if (!canonical || !canonical.name || !exact.name || !exact.category ||
      (labelEvidence.brand && labelEvidence.brand.key !== canonical.key) ||
      (labelEvidence.product && labelEvidence.product.key !== exact.key)) return { suggestion: {} };
    // An ambiguous label result alone has no claim, but an independently
    // recognized competing brand is still a reason not to suggest this code.
    if (!labelEvidence.brand && brands.some((brand) => brand.key !== canonical.key &&
      photoLabelCatalogEvidence(labels, [brand], products).brand)) return { suggestion: {} };
    if (!labelEvidence.product && products.some((product) => product.key !== exact.key &&
      product.brandKey === canonical.key && photoLabelCatalogEvidence(labels, [canonical], [product]).product)) {
      return { suggestion: {} };
    }
    evidence = {
      brand: { key: canonical.key, name: canonical.name, matchedBrand: canonical.name },
      product: { key: exact.key, brandKey: canonical.key, name: exact.name, category: exact.category, matchedModel: exact.name },
    };
  }

  const { brand, product } = evidence;
  return {
    ...evidence,
    suggestion: {
      ...(brand ? { brand: brand.name } : {}),
      ...(product ? { model: product.name, category: product.category } : {}),
    },
  };
}
