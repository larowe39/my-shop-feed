import { catalogEvidenceFromWebLabel } from "./localPhotoRecognition.ts";
import type { WebLabelLine } from "./readLocalWebLabel.ts";
import starterBrands from "./uploadCatalogBrands.json" with { type: "json" };

const approvedBrand = { key: "red-bull", name: "Red Bull", aliases: ["RedBull"] } as const;
const approvedProduct = {
  key: "red-bull-energy-drink", brandKey: approvedBrand.key, name: "Red Bull Energy Drink",
  category: "food-drink", models: [], verifiedPrintedNames: ["Red Bull Energy Drink", "RedBull Energy Drink"],
} as const;

const normalized = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const competing = new Set(starterBrands.map((row) => normalized(row.name))
  .filter((name) => name && name !== "red bull" && name !== "redbull"));

export type LocalWebLabelPick = {
  brand: { id: null; slug: "red-bull"; name: "Red Bull" };
  product: { id: null; key: "red-bull-energy-drink"; name: "Red Bull Energy Drink"; category: "food-drink"; model: null };
};

export function localWebLabelSuggestion(lines: readonly WebLabelLine[]): LocalWebLabelPick | null {
  // The pilot supports one conservative printed phrase. An independently
  // read competing starter brand vetoes even an otherwise matching label.
  if (lines.length > 32 || lines.some((line) => line.confidence >= 0.85 && line.confidence <= 1 &&
    line.text.length <= 160 && competing.has(normalized(line.text)))) return null;
  const review = catalogEvidenceFromWebLabel(lines, [approvedBrand], [approvedProduct]);
  if (review.brand?.key !== approvedBrand.key || review.product?.key !== approvedProduct.key) return null;
  return {
    brand: { id: null, slug: approvedBrand.key, name: approvedBrand.name },
    product: {
      id: null, key: approvedProduct.key, name: approvedProduct.name, category: approvedProduct.category, model: null,
    },
  };
}
