// Read only the public catalog-data checked into this checkout. No environment
// config, project connection, retailer request, or live catalog assumption.
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
import catalogLoader from "./lib/catalogDataLoader.js";
import { catalogTradeItemForms } from "../lib/catalogTradeItemCode.ts";
import { normalizeCatalogText } from "../lib/catalogMatching.ts";

const catalogDir = fileURLToPath(new URL("../catalog-data", import.meta.url));

function addToIndex(index, code, sku) {
  if (!index.has(code)) index.set(code, new Set());
  index.get(code).add(sku);
}

export function auditPhotoBarcodeCoverage(products) {
  if (!Array.isArray(products)) throw new Error("A validated local product list is required.");
  const directIndex = new Map(), scopedIndex = new Map(), allIndex = new Map();
  const itemCodes = new Map(), categoryGroups = new Map();
  let invalidOrNonCanonicalFields = 0, unsupportedLabelFields = 0;

  const candidateCode = (raw) => {
    if (raw === null || raw === undefined || raw === "") return null;
    if (typeof raw !== "string" || !/^\d+$/.test(raw)) {
      invalidOrNonCanonicalFields++;
      return null;
    }
    const padded = catalogTradeItemForms(raw).find((code) => code.length === 14);
    if (!padded) { invalidOrNonCanonicalFields++; return null; }
    // This reader handles full EAN-13 and UPC-A labels, not EAN-8 or
    // non-zero-leading 14-digit carton codes.
    if (raw.length === 8 || (raw.length === 14 && !raw.startsWith("0"))) {
      unsupportedLabelFields++;
      return null;
    }
    return padded;
  };
  const codesOf = (row) => [candidateCode(row.gtin), candidateCode(row.upc)].filter(Boolean);

  for (const row of products) {
    const { slug, brandSlug, category } = row ?? {};
    if (![slug, brandSlug, category].every((value) => typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) ||
        itemCodes.has(slug) || (row.variants !== undefined && !Array.isArray(row.variants))) {
      throw new Error("The catalog has an invalid or duplicate product; no partial coverage report was produced.");
    }
    const direct = new Set(codesOf(row));
    const variants = new Set((row.variants ?? []).flatMap(codesOf));
    itemCodes.set(slug, { brandSlug, category, direct, variants });
    for (const code of direct) addToIndex(directIndex, code, slug);
    for (const code of new Set([...direct, ...variants])) {
      addToIndex(scopedIndex, `${brandSlug}:${code}`, slug);
      addToIndex(allIndex, code, slug);
    }
  }

  const empty = () => ({ products: 0, directCodeProducts: 0, variantOnlyProducts: 0, noSupportedCodes: 0,
    globallySuggestible: 0, suggestibleWithinBrand: 0 });
  const total = empty();
  for (const { brandSlug, category, direct, variants } of itemCodes.values()) {
    if (!categoryGroups.has(category)) categoryGroups.set(category, empty());
    for (const tally of [total, categoryGroups.get(category)]) {
      tally.products++;
      if (direct.size) tally.directCodeProducts++;
      else if (variants.size) tally.variantOnlyProducts++;
      else tally.noSupportedCodes++;
      if ([...direct].some((code) => directIndex.get(code).size === 1)) tally.globallySuggestible++;
      if ([...direct, ...variants].some((code) => scopedIndex.get(`${brandSlug}:${code}`).size === 1)) tally.suggestibleWithinBrand++;
    }
  }
  const collisions = (index) => [...index.values()].filter((rows) => rows.size > 1).length;
  return {
    scope: "checked-in catalog files only; not the hosted catalog",
    brands: new Set([...itemCodes.values()].map((row) => row.brandSlug)).size,
    ...total,
    invalidOrNonCanonicalFields, unsupportedLabelFields,
    directCodesWithMultipleProducts: collisions(directIndex),
    brandScopedCodesWithMultipleProducts: collisions(scopedIndex),
    codesSharedByMoreThanOneBrand: [...allIndex.values()].filter((rows) =>
      new Set([...rows].map((slug) => itemCodes.get(slug).brandSlug)).size > 1).length,
    byCategory: [...categoryGroups.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([category, counts]) => ({ category, ...counts })),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 2) throw new Error("Run without arguments to audit only checked-in catalog data.");
    const catalog = catalogLoader.loadAndValidateCatalogData(catalogDir, normalizeCatalogText);
    if (catalog.errors.length || !catalog.products.length) throw new Error("Local catalog validation failed or found no products.");
    console.log(JSON.stringify(auditPhotoBarcodeCoverage(catalog.products), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
