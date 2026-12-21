import { findStarterCaptionTag, indexStarterCaptionTags } from "./captionStarterTag";
import { resolveListingDepartment } from "../constants/categories";
import { catalogTradeItemForms } from "./catalogTradeItemCode";
import { normalizeCatalogText } from "./catalogMatching";
import { supabase } from "./supabase";
import { resolveUploadCatalogDepartment } from "./uploadCatalogDepartment";
import catalogBrands from "./uploadCatalogBrands.json";
import catalogProducts from "./uploadCatalogProducts.json";
import { FOOD_DRINK_DEPARTMENT, FOOD_DRINK_DISCOVERY_PILOT } from "./discoveryTaxonomy";

const seeds = FOOD_DRINK_DISCOVERY_PILOT
  ? [...catalogBrands, { slug: "red-bull", name: "Red Bull" }] : catalogBrands;
const starterProducts = FOOD_DRINK_DISCOVERY_PILOT
  ? [...catalogProducts, { brand: "red-bull", slug: "red-bull-energy-drink",
    name: "Red Bull Energy Drink", model: null, category: FOOD_DRINK_DEPARTMENT }] : catalogProducts;

export { TAGGED_PHOTO_COMPOSER } from "./taggedComposerMode";
export type UploadBrand = { id: string | null; slug: string; name: string };
export type UploadProduct = { id: string | null; key: string; name: string; model: string | null; category: string | null };
export type UploadCatalogOptions<T> = { rows: T[]; complete: boolean };

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const maxOptions = 12;
const starterCaptionIndex = indexStarterCaptionTags(seeds, starterProducts);

export function starterCatalogPickFromCaption(caption: string): { brand: UploadBrand; product: UploadProduct } | null {
  const match = findStarterCaptionTag(caption, starterCaptionIndex);
  if (!match) return null;
  const category = resolveListingDepartment(match.product.category)?.id;
  return category ? {
    brand: { ...match.brand, id: null },
    product: { id: null, key: match.product.slug, name: match.product.name, model: match.product.model, category },
  } : null;
}
function lookupPattern(term: string) {
  const trimmed = term.trim().slice(0, 80).replace(/[\u0000-\u001f*]/g, " ").trim();
  return trimmed ? "%" + trimmed.replace(/[\\%_]/g, "\\$&") + "%" : null;
}

function slugPrefixFor(normalized: string): string | null {
  const slug = normalized.replace(/ /g, "-");
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : null;
}

function compactToken(text: string | null | undefined) {
  return normalizeCatalogText(text).replace(/ /g, "");
}

function readBrand(row: unknown): UploadBrand | null {
  if (!row || typeof row !== "object") return null;
  const value = row as Record<string, unknown>;
  return typeof value.id === "string" && uuid.test(value.id) && typeof value.slug === "string" &&
    typeof value.name === "string" && value.name.trim() ? { id: value.id, slug: value.slug, name: value.name } : null;
}

export function combineUploadBrands(term: string, live: readonly UploadBrand[] = []): UploadBrand[] {
  const search = normalizeCatalogText(term);
  if (!search) return [];
  const unique = new Map<string, UploadBrand>();
  for (const row of live) {
    const key = normalizeCatalogText(row.name);
    if (key && !unique.has(key)) unique.set(key, row);
  }
  for (const row of seeds) {
    const key = normalizeCatalogText(row.name);
    if ((key.includes(search) || compactToken(row.name).includes(compactToken(term))) && !unique.has(key)) {
      unique.set(key, { ...row, id: null });
    }
  }
  const rank = (label: string) => {
    const key = normalizeCatalogText(label);
    return key === search ? 0 : key.startsWith(search) ? 1 : key.includes(search) ? 2 : 3;
  };
  return [...unique.values()].sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name)).slice(0, maxOptions);
}

export function combineUploadProducts(brand: UploadBrand, term: string, live: readonly UploadProduct[]) {
  const search = normalizeCatalogText(term);
  const results = [...live];
  const known = new Set(results.map(({ name }) => normalizeCatalogText(name)));
  for (const item of starterProducts) {
    const name = normalizeCatalogText(item.name);
    const matches = !search || name.includes(search) || normalizeCatalogText(item.model).includes(search) ||
      compactToken(item.name).includes(compactToken(term)) || compactToken(item.model).includes(compactToken(term));
    if (item.brand !== brand.slug || !matches || known.has(name)) continue;
    known.add(name);
    results.push({ id: null, key: item.slug, name: item.name, model: item.model,
      category: resolveListingDepartment(item.category)?.id ?? null });
  }
  return results.slice(0, 20);
}

// Keep a missing or unresponsive catalog index from blocking the others.
function boundedCatalogRead<T>(signal: AbortSignal, read: (signal: AbortSignal) => PromiseLike<T>, timeoutMs = 1_800): Promise<T | null> {
  if (signal.aborted) return Promise.resolve(null);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  let cancel: () => void = () => {};
  const deadline = new Promise<null>((resolve) => {
    cancel = () => {
      controller.abort();
      resolve(null);
    };
    signal.addEventListener("abort", cancel, { once: true });
    timer = setTimeout(cancel, timeoutMs);
  });
  return Promise.race([
    Promise.resolve().then(() => read(controller.signal)).catch(() => null),
    deadline,
  ]).finally(() => {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  });
}

function verifiedPreview<T>(signal: AbortSignal, receive?: (rows: readonly T[]) => void) {
  const rows = new Map<string, T>();
  return (items: readonly T[], getKey: (item: T) => string) => {
    if (!receive || signal.aborted) return;
    const before = rows.size;
    for (const item of items) {
      const key = getKey(item);
      if (!rows.has(key)) rows.set(key, item);
    }
    if (rows.size > before) receive([...rows.values()]);
  };
}

function catalogRowsAvailable(result: { data?: unknown; error?: unknown } | null): boolean {
  return result !== null && !result.error && Array.isArray(result.data);
}

export async function findUploadBrands(
  term: string, signal: AbortSignal, onAvailable?: (rows: readonly UploadBrand[]) => void,
): Promise<UploadCatalogOptions<UploadBrand>> {
  const pattern = lookupPattern(term);
  const normalizedTerm = normalizeCatalogText(term.slice(0, 80));
  if (!pattern || normalizedTerm.length < 2) return { rows: [], complete: true };
  // An indexed slug can match a name typed without accents or with hyphens.
  const slugPrefix = slugPrefixFor(normalizedTerm);
  const preview = verifiedPreview(signal, onAvailable);
  const [names, aliases, slugs] = await Promise.all([
    boundedCatalogRead(signal, (abort) => supabase.from("catalog_brands").select("id, slug, name").ilike("name", pattern)
      .order("name").order("id").limit(16).abortSignal(abort)).then((result) => {
      if (catalogRowsAvailable(result)) {
        preview((result?.data ?? []).flatMap((row) => {
          const item = readBrand(row);
          return item ? [item] : [];
        }), (item) => item.slug);
      }
      return result;
    }),
    boundedCatalogRead(signal, (abort) => supabase.from("catalog_aliases").select("entity_id").eq("entity_type", "brand")
      .eq("normalized_alias", normalizedTerm).limit(8).abortSignal(abort), 1_000),
    slugPrefix ? boundedCatalogRead(signal, (abort) => supabase.from("catalog_brands").select("id, slug, name")
      .like("slug", slugPrefix + "%").order("slug").limit(8).abortSignal(abort), 1_100) : Promise.resolve(null),
  ]);
  if (signal.aborted) return { rows: [], complete: false };
  let complete = catalogRowsAvailable(names) && catalogRowsAvailable(aliases) && (!slugPrefix || catalogRowsAvailable(slugs));
  const brands = !names || names.error ? [] : (names.data ?? []).flatMap((row) => {
    const brand = readBrand(row);
    return brand ? [brand] : [];
  });
  if (slugPrefix && slugs && !slugs.error) for (const row of slugs.data ?? []) {
    const brand = readBrand(row);
    if (brand?.slug.startsWith(slugPrefix)) brands.push(brand);
  }
  const aliasIds = !aliases || aliases.error ? [] : [...new Set((aliases.data ?? []).flatMap(({ entity_id }) =>
    typeof entity_id === "string" && uuid.test(entity_id) ? [entity_id] : []))];
  if (aliasIds.length && !signal.aborted) {
    const resolved = await boundedCatalogRead(signal, (abort) => supabase.from("catalog_brands").select("id, slug, name")
      .in("id", aliasIds).limit(8).abortSignal(abort), 800);
    if (signal.aborted) return { rows: [], complete: false };
    complete &&= catalogRowsAvailable(resolved);
    if (resolved && !resolved.error) for (const row of resolved.data ?? []) {
      const brand = readBrand(row);
      if (brand && aliasIds.includes(brand.id ?? "")) brands.push(brand);
    }
  }
  // Usable positive suggestions may still be selected. Empty results from
  // one index cannot certify that a brand is absent from the others.
  if (!brands.length && !complete) throw new Error("Catalog brand search is unavailable.");
  return { rows: brands, complete };
}

function relation(row: unknown): Record<string, unknown> | undefined {
  const value = Array.isArray(row) ? row.length === 1 ? row[0] : undefined : row;
  return value && typeof value === "object" ? value as Record<string, unknown> : undefined;
}

function department(subcategory: unknown, family: unknown): string | null {
  const labels = (row: unknown) => relation(relation(row)?.catalog_categories);
  return resolveUploadCatalogDepartment(labels(subcategory), labels(relation(family)?.catalog_subcategories));
}

export type PhotoCatalogPick =
  | { state: "match"; brand: UploadBrand; product: UploadProduct }
  | { state: "missing" | "ambiguous" | "unavailable" };

export async function findIndexedPhotoProduct(code: string, signal: AbortSignal): Promise<PhotoCatalogPick> {
  const forms = catalogTradeItemForms(code);
  if (!forms.length || signal.aborted) return { state: "missing" };
  // Only indexed public product fields are checked without a brand. Do not
  // scan unindexed variants globally or broaden to fuzzy model/brand terms.
  const limit = 4;
  const fields = "id, brand_id, name, model_number, gtin, upc, catalog_brands!inner(id, slug, name), catalog_subcategories(catalog_categories(slug, name)), catalog_product_families(catalog_subcategories(catalog_categories(slug, name)))";
  const indexes = ["gtin", "upc"] as const;
  const reads = await Promise.all(indexes.map((index) => boundedCatalogRead(signal, (abort) =>
    supabase.from("catalog_products").select(fields).in(index, forms).order("id").limit(limit).abortSignal(abort))));
  if (signal.aborted || reads.some((result) => !result || result.error || !Array.isArray(result.data))) {
    return { state: "unavailable" };
  }
  if (reads.some((result) => (result?.data?.length ?? 0) >= limit)) return { state: "ambiguous" };

  const candidates = new Map<string, { brand: UploadBrand; product: UploadProduct }>();
  for (const [i, read] of reads.entries()) for (const row of read?.data ?? []) {
    const persistedCode = row[indexes[i]];
    const brand = readBrand(relation(row.catalog_brands));
    if (typeof persistedCode !== "string" || !forms.includes(persistedCode) ||
        !brand || brand.id !== row.brand_id || typeof row.id !== "string" || !uuid.test(row.id) ||
        typeof row.name !== "string" || !row.name.trim()) {
      // Don't turn a malformed or mis-scoped response into a unique match.
      return { state: "unavailable" };
    }
    const existing = candidates.get(row.id);
    if (existing) {
      if (existing.brand.id !== brand.id || existing.product.name !== row.name) return { state: "unavailable" };
      continue;
    }
    candidates.set(row.id, { brand, product: { id: row.id, key: row.id, name: row.name, model: row.model_number ?? null,
      category: department(row.catalog_subcategories, row.catalog_product_families) } });
  }
  if (candidates.size > 1) return { state: "ambiguous" };
  const pick = candidates.values().next().value;
  return pick ? { state: "match", ...pick } : { state: "missing" };
}

export async function findUploadProducts(
  brand: UploadBrand, term: string, signal: AbortSignal, exactBarcodeOnly = false,
  onAvailable?: (rows: readonly UploadProduct[]) => void,
  policy?: { requireUncapped?: boolean },
): Promise<UploadCatalogOptions<UploadProduct>> {
  let id = brand.id;
  if (!id) {
    const match = await boundedCatalogRead(signal, (abort) => supabase.from("catalog_brands").select("id, slug, name")
      .eq("slug", brand.slug).limit(1).abortSignal(abort), 1_100);
    if (signal.aborted) return { rows: [], complete: false };
    if (!match || !catalogRowsAvailable(match)) throw new Error("Catalog product search is unavailable.");
    const row = match.data?.[0];
    const candidate = readBrand(row);
    if (candidate?.slug === brand.slug) id = candidate.id;
    else if (row) throw new Error("Catalog product search is unavailable.");
  }
  if (signal.aborted) return { rows: [], complete: false };
  if (!id || !uuid.test(id)) return { rows: [], complete: !id };
  const activeBrand = id;
  let pageAtLimit = false;
  const recordPage = (result: { data?: unknown; error?: unknown } | null, limit: number) => {
    if (policy?.requireUncapped && result && !result.error && Array.isArray(result.data) && result.data.length >= limit) {
      pageAtLimit = true;
    }
  };
  const productFields = "id, brand_id, name, model_number, catalog_subcategories(catalog_categories(slug, name)), catalog_product_families(catalog_subcategories(catalog_categories(slug, name)))";
  const query = (abort: AbortSignal) => supabase.from("catalog_products")
    .select(productFields)
    .eq("brand_id", activeBrand).order("name").order("id").limit(20).abortSignal(abort);
  const pattern = lookupPattern(term);
  const exactAlias = normalizeCatalogText(term.slice(0, 80));
  const tradeCodes = catalogTradeItemForms(term);
  const readProduct = (row: Record<string, unknown>): UploadProduct | null => {
    if (row.brand_id !== activeBrand || typeof row.id !== "string" || !uuid.test(row.id) ||
        typeof row.name !== "string" || !row.name.trim()) return null;
    return { id: row.id, key: row.id, name: row.name, model: typeof row.model_number === "string" ? row.model_number : null,
      category: department(row.catalog_subcategories, row.catalog_product_families) };
  };
  // Barcode evidence waits for its exact-code indexes rather than offering an
  // early text match that could be mistaken for the product number.
  const preview = verifiedPreview(signal, !exactBarcodeOnly && !tradeCodes.length ? onAvailable : undefined);
  const previewProducts = (result: { data?: unknown; error?: unknown } | null) => {
    recordPage(result, 20);
    if (!result || result.error || !Array.isArray(result.data)) return;
    preview(result.data.flatMap((row) => {
      const product = row && typeof row === "object" ? readProduct(row) : null;
      return product ? [product] : [];
    }), (product) => product.key);
  };
  const names = exactBarcodeOnly ? Promise.resolve(null) : boundedCatalogRead(signal, (abort) =>
    pattern ? query(abort).ilike("name", pattern) : query(abort), 3_500).then((result) => {
    previewProducts(result);
    return result;
  });
  const models = !exactBarcodeOnly && pattern ? boundedCatalogRead(signal, (abort) =>
    query(abort).ilike("model_number", pattern)).then((result) => {
    previewProducts(result);
    return result;
  }) : Promise.resolve(null);
  const aliases = !exactBarcodeOnly && pattern && exactAlias ? (async () => {
    const aliasRows = await boundedCatalogRead(signal, (abort) => supabase.from("catalog_aliases").select("entity_id")
      .eq("entity_type", "product").eq("normalized_alias", exactAlias).limit(8).abortSignal(abort));
    recordPage(aliasRows, 8);
    const ids = [...new Set(aliasRows?.error ? [] : (aliasRows?.data ?? [])
      .map(({ entity_id }) => entity_id)
      .filter((id): id is string => typeof id === "string" && uuid.test(id)))];
    const result = ids.length ? await boundedCatalogRead(signal, (abort) => query(abort).in("id", ids)) : null;
    recordPage(result, 20);
    return { result, complete: catalogRowsAvailable(aliasRows) && (!ids.length || catalogRowsAvailable(result)) };
  })() : Promise.resolve(null);
  // A slug read is optional: older/partial catalogs still use names,
  // models and aliases. The request is always restricted to the chosen brand.
  if (exactBarcodeOnly && !tradeCodes.length) throw new Error("Catalog barcode search is unavailable.");
  const productSlug = !exactBarcodeOnly && exactAlias.length >= 4 && !tradeCodes.length ? slugPrefixFor(exactAlias) : null;
  const slugs = productSlug ? boundedCatalogRead(signal, (abort) =>
    supabase.from("catalog_products").select(`slug, ${productFields}` as const).eq("brand_id", activeBrand)
      .like("slug", productSlug + "%").order("slug").limit(8).abortSignal(abort), 1_100).then((result) => {
        recordPage(result, 8);
        return result && !result.error ? { ...result, data: (result.data ?? []).filter((row) =>
          row.brand_id === activeBrand && typeof row.slug === "string" && row.slug.startsWith(productSlug)) } : result;
      })
    : Promise.resolve(null);
  const skuFields = ["gtin", "upc"] as const;
  const exactProducts = tradeCodes.length ? skuFields.map((field) => boundedCatalogRead(signal, (abort) =>
    query(abort).in(field, tradeCodes)).then((result) => {
    recordPage(result, 20);
    return result;
  })) : [];
  const exactVariantProducts = tradeCodes.length ? (async () => {
    const reads = await Promise.all(skuFields.map((field) => boundedCatalogRead(signal, (abort) =>
      supabase.from("catalog_product_variants").select("product_id,catalog_products!inner(brand_id)")
        .eq("catalog_products.brand_id", activeBrand).in(field, tradeCodes).limit(8).abortSignal(abort))));
    reads.forEach((read) => recordPage(read, 8));
    const ids = [...new Set(reads.flatMap((result) => !result || result.error ? [] :
      (result.data ?? []).flatMap((row) => relation(row.catalog_products)?.brand_id === activeBrand &&
        typeof row.product_id === "string" && uuid.test(row.product_id) ? [row.product_id] : [])))];
    const resolved = ids.length ? await boundedCatalogRead(signal, (abort) => query(abort).in("id", ids)) : null;
    recordPage(resolved, 20);
    return {
      resolved,
      complete: reads.every((read) => read && !read.error && Array.isArray(read.data)) &&
        (!ids.length || !!resolved && !resolved.error && Array.isArray(resolved.data)),
    };
  })() : Promise.resolve(null);
  const [nameResult, modelResult, aliasResult, slugResult, exactReads, variants] = await Promise.all([
    names, models, aliases, slugs, Promise.all(exactProducts), exactVariantProducts,
  ]);
  if (signal.aborted) return { rows: [], complete: false };
  const ordinaryReads = [nameResult, modelResult, aliasResult?.result ?? null, slugResult];
  const codeReads = [...exactReads, variants?.resolved ?? null];
  const usableRows = (result: (typeof ordinaryReads)[number]) =>
    result && !result.error && Array.isArray(result.data) ? result.data : null;
  const exactIds = new Set(codeReads.flatMap((result) => (usableRows(result) ?? []).flatMap((row) =>
    row.brand_id === activeBrand && typeof row.id === "string" ? [row.id] : [])));
  const reads = [...codeReads, ...ordinaryReads].flatMap((result) =>
    result && !result.error && Array.isArray(result.data) ? [result.data] : []);
  const results = new Map<string, UploadProduct>();
  for (const row of reads.flat()) {
    const product = readProduct(row);
    if (product && !results.has(product.key)) results.set(product.key, product);
  }
  // A match can still be used from an available index, but an empty
  // answer requires all applicable indexes to have answered coherently.
  const exactComplete = !tradeCodes.length || (variants?.complete && exactReads.every(catalogRowsAvailable));
  const textComplete = exactBarcodeOnly || (catalogRowsAvailable(nameResult) &&
    (!pattern || catalogRowsAvailable(modelResult)) &&
    (!pattern || !exactAlias || aliasResult?.complete) &&
    (!productSlug || catalogRowsAvailable(slugResult)));
  if (!results.size && !(exactComplete && textComplete) && !signal.aborted) {
    throw new Error(exactBarcodeOnly ? "Catalog barcode search is unavailable." : "Catalog product search is unavailable.");
  }
  // A full page is useful for suggestions, but cannot prove a match is
  // unique. Only explicit exact starter review opts into this constraint.
  const complete = Boolean(exactComplete && textComplete && !pageAtLimit);
  if (!pattern) return { rows: [...results.values()], complete };
  const exactTerm = compactToken(term);
  const rank = ({ id, name, model }: UploadProduct) =>
    id && exactIds.has(id) ? 0 : [compactToken(name), compactToken(model)].includes(exactTerm) ? 1 : 2;
  return { rows: [...results.values()].sort((a, b) => rank(a) - rank(b)), complete };
}
