import { catalogEvidenceFromWebLabel } from "./localPhotoRecognition.ts";
import type { WebLabelLine } from "./readLocalWebLabel.ts";
import starterBrands from "./uploadCatalogBrands.json" with { type: "json" };
import starterProducts from "./uploadCatalogProducts.json" with { type: "json" };

const approvedBrands = [
  { key: "red-bull", name: "Red Bull", aliases: ["RedBull"] },
  { key: "sony", name: "Sony" },
  { key: "canon", name: "Canon" },
] as const;
const drink = {
  key: "red-bull-energy-drink", brandKey: "red-bull", name: "Red Bull Energy Drink",
  category: "food-drink", models: [] as string[], model: null,
  verifiedPrintedNames: ["Red Bull Energy Drink", "RedBull Energy Drink"],
} as const;

// The rest of these two brands’ exact seed models remain in the ambiguity
// check. They cannot become a suggestion unless explicitly in this roster.
const possibleModels = starterProducts.flatMap((item) =>
  item.category === "electronics" && (item.brand === "sony" || item.brand === "canon") &&
    typeof item.model === "string" && /\d/.test(item.model)
    ? [{ key: item.slug, brandKey: item.brand, name: item.name, category: "electronics" as const,
      models: [item.model], model: item.model }]
    : [],
);
const reviewedKeys = new Set(["red-bull-energy-drink", "sony-a7-iv", "canon-eos-r10"]);
const products = [drink, ...possibleModels];
const normalized = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const allowedNames = new Set(["red bull", "redbull", "sony", "canon"]);
const competing = new Set(starterBrands.map((row) => normalized(row.name))
  .filter((name) => name && !allowedNames.has(name)));

export const LOCAL_LABEL_CATEGORY_TITLES = { "food-drink": "Food & Drink", electronics: "Electronics" } as const;
export type LocalWebLabelPick = {
  brand: { id: null; slug: (typeof approvedBrands)[number]["key"]; name: (typeof approvedBrands)[number]["name"] };
  product: { id: null; key: string; name: string; category: keyof typeof LOCAL_LABEL_CATEGORY_TITLES; model: string | null };
};

export function localWebLabelSuggestion(
  lines: readonly WebLabelLine[], selectedCategory?: string,
): LocalWebLabelPick | null {
  if (lines.length > 32 || lines.some((line) => line.confidence >= 0.85 && line.confidence <= 1 &&
    line.text.length <= 160 && competing.has(normalized(line.text)))) return null;
  const review = catalogEvidenceFromWebLabel(lines, approvedBrands, products);
  const product = products.find((row) => row.key === review.product?.key && reviewedKeys.has(row.key));
  const brand = approvedBrands.find((row) => row.key === review.brand?.key && row.key === product?.brandKey);
  if (!brand || !product || (selectedCategory && selectedCategory !== product.category)) return null;
  return {
    brand: { id: null, slug: brand.key, name: brand.name },
    product: { id: null, key: product.key, name: product.name, category: product.category, model: product.model },
  };
}
