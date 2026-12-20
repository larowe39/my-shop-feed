import type { Product, SellerProfile } from "../hooks/ProductsContext";
import { publicPhotoPostCaption, PHOTO_POST_CAPTION_MAX_LENGTH } from "./photoPostCaption.ts";

export function normalizeSearchQuery(value?: string | null): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function words(value: string): string[] {
  return normalizeSearchQuery(value).split(" ").filter(Boolean);
}

function uniqueWords(value: string): string[] {
  return Array.from(new Set(words(value)));
}

/** Build a collection-search field without indexing captions from unavailable photos. */
export function approvedCollectionCaptionText(product: Product, enabled: boolean): string {
  return enabled ? normalizeSearchQuery(publicPhotoPostCaption(product)?.slice(0, PHOTO_POST_CAPTION_MAX_LENGTH)) : "";
}

/** Prepare optional caption lookup once for each eligible collection photo. */
export function approvedCollectionCaptionWords(product: Product, enabled: boolean): ReadonlySet<string> {
  return new Set(words(approvedCollectionCaptionText(product, enabled)));
}

/** Keep caption matches explainable by a whole word in the public excerpt. */
export function collectionCaptionContainsWords(captionWords: ReadonlySet<string>, queryWords: readonly string[]): boolean {
  return queryWords.some((word) => word.length >= 3) && queryWords.every((word) => captionWords.has(word));
}

/** Return a short plain-text excerpt only when an approved public caption explains the match. */
export function searchPhotoCaptionExcerpt(product: Product, query: string): string | null {
  const caption = publicPhotoPostCaption(product)?.slice(0, PHOTO_POST_CAPTION_MAX_LENGTH).replace(/\s+/g, " ");
  const wanted = new Set(uniqueWords(query).filter((token) => token.length >= 3));
  if (!caption || !wanted.size) return null;
  const match = [...caption.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].find((word) =>
    wanted.has(normalizeSearchQuery(word[0])));
  if (!match || match.index === undefined) return null;
  const before = Math.max(0, match.index - 22);
  const after = Math.min(caption.length, Math.max(before + 104, match.index + match[0].length));
  const boundary = before > 0 ? caption.indexOf(" ", before - 1) : -1;
  const start = before === 0 ? 0 : boundary >= 0 && boundary < match.index ? boundary + 1 : match.index;
  const splitAfter = after < caption.length ? caption.lastIndexOf(" ", after) : -1;
  const end = splitAfter >= match.index + match[0].length ? splitAfter : after;
  const excerpt = caption.slice(start, end).trim();
  return excerpt ? `${start ? "…" : ""}${excerpt}${end < caption.length ? "…" : ""}` : null;
}

function fieldRelevance(field: string, queryTokens: string[]): number {
  return wordRelevance(uniqueWords(field), queryTokens);
}

function wordRelevance(fieldTokens: string[], queryTokens: string[]): number {
  if (!fieldTokens.length || !queryTokens.length) return 0;

  return queryTokens.reduce((score, queryToken) => {
    if (fieldTokens.includes(queryToken)) return score + 30;
    if (fieldTokens.some((fieldToken) => fieldToken.startsWith(queryToken))) return score + 20;
    if (fieldTokens.some((fieldToken) => fieldToken.includes(queryToken))) return score + 8;
    return score;
  }, 0);
}

function containsToken(fieldToken: string, queryToken: string): boolean {
  return fieldToken.includes(queryToken);
}

// At most one insertion, deletion, substitution, or adjacent swap.
// Restrict fuzzy matching to ordinary words, not numeric/model identifiers.
function oneTypo(query: string, target: string, hasContext: boolean): boolean {
  const minQueryLength = hasContext ? 3 : 4;
  if (query.length < minQueryLength || target.length < 4 || query.length > 32 || target.length > 32 ||
      !/^[a-z]+$/.test(query) || !/^[a-z]+$/.test(target) ||
      Math.abs(query.length - target.length) > 1 || query === target) return false;

  let offset = 0;
  while (offset < Math.min(query.length, target.length) && query[offset] === target[offset]) offset++;
  if (query.length === target.length) {
    const replacement = query.slice(offset + 1) === target.slice(offset + 1);
    const swap = query[offset] === target[offset + 1] && query[offset + 1] === target[offset] &&
      query.slice(offset + 2) === target.slice(offset + 2);
    return replacement || swap;
  }
  const [shorter, longer] = query.length < target.length ? [query, target] : [target, query];
  return shorter.slice(offset) === longer.slice(offset + 1);
}

type PreparedProduct = {
  product: Product;
  title: string;
  brand: string;
  titleTokens: string[];
  brandTokens: string[];
  catalogTokens: string[];
  categoryTokens: string[];
  publicCaptionTokens: string[];
  combinedTokens: string[];
};

function prepareProduct(product: Product, includeApprovedCaptions: boolean): PreparedProduct {
  const title = normalizeSearchQuery(product.title);
  const brand = normalizeSearchQuery(product.brand);
  const category = normalizeSearchQuery(product.category);
  const catalogTerms = (product.catalog_search_terms ?? []).join(" ");
  const publicCaption = includeApprovedCaptions ? publicPhotoPostCaption(product) : null;
  return {
    product,
    title,
    brand,
    titleTokens: uniqueWords(title),
    brandTokens: uniqueWords(brand),
    catalogTokens: uniqueWords(catalogTerms),
    categoryTokens: uniqueWords(category),
    publicCaptionTokens: publicCaption
      ? uniqueWords(publicCaption.slice(0, PHOTO_POST_CAPTION_MAX_LENGTH)).filter((token) => token.length >= 3) : [],
    combinedTokens: uniqueWords(`${brand} ${title} ${catalogTerms}`),
  };
}

// The caller passes an immutable, visibility-filtered snapshot and rebuilds
// this function when that snapshot changes. The first nonempty search prepares
// its rows; the next keystrokes reuse them without changing ranking behavior.
type ProductSearchGroups = {
  ranked: Product[];
  matches: Product[];
  partialMatches: Product[];
};

export function prepareProductSearchGroups(products: Product[], { includeApprovedCaptions = false } = {}):
  (query: string) => ProductSearchGroups {
  let rows: PreparedProduct[] | undefined;
  return (query) => {
    const tokens = uniqueWords(query);
    if (!tokens.length) return { ranked: [], matches: [], partialMatches: [] };
    return rankPreparedProducts(rows ??= products.map((product) => prepareProduct(product, includeApprovedCaptions)), tokens);
  };
}

export function prepareProductSearch(products: Product[]): (query: string) => Product[] {
  const groups = prepareProductSearchGroups(products);
  return (query) => groups(query).ranked;
}

export function rankSearchProducts(products: Product[], query: string): Product[] {
  return prepareProductSearch(products)(query);
}

function rankPreparedProducts(rows: PreparedProduct[], queryTokens: string[]): ProductSearchGroups {
  const normalizedQuery = queryTokens.join(" ");
  const candidates = rows.map((row, index) => {
    const { product, title, brand, combinedTokens, publicCaptionTokens } = row;
    // A caption is context, not item identification. Match whole words only;
    // leave shorter fragments and typo recovery to the existing catalog fields.
    const missing = queryTokens.filter((queryToken) =>
      !combinedTokens.some((fieldToken) => containsToken(fieldToken, queryToken)) && !publicCaptionTokens.includes(queryToken)
    );
    const matchedTokenCount = queryTokens.length - missing.length;
    if (!matchedTokenCount) return { product, score: 0, missing, combinedTokens };

    let score = matchedTokenCount * 180;
    if (title === normalizedQuery) score += 1000;
    if (`${brand} ${title}` === normalizedQuery) score += 1200;
    if (brand === normalizedQuery) score += 700;
    score += wordRelevance(row.titleTokens, queryTokens) * 4;
    score += wordRelevance(row.brandTokens, queryTokens) * 5;
    score += wordRelevance(row.catalogTokens, queryTokens) * 3;
    score += wordRelevance(row.categoryTokens, queryTokens);
    score += queryTokens.filter((token) => publicCaptionTokens.includes(token)).length * 5;

    if (queryTokens.every((queryToken) => row.titleTokens.includes(queryToken))) score += 300;

    // Feed position can break ties among textual matches, but never create a result.
    score += (rows.length - index) / Math.max(1, rows.length);
    return { product, score, missing, combinedTokens };
  });

  const literal = candidates.filter(({ score }) => score > 0).sort((a, b) => b.score - a.score);
  const ranked = literal.map(({ product }) => product);
  const complete = literal.filter(({ missing }) => !missing.length);
  if (complete.length) {
    return {
      ranked,
      matches: complete.map(({ product }) => product),
      partialMatches: literal.filter(({ missing }) => missing.length).map(({ product }) => product),
    };
  }
  if (queryTokens.length > 8) return { ranked, matches: ranked, partialMatches: [] };

  // Only recover a typo if no listing covers every query word literally.
  // Multi-word searches still require every other word to match unchanged.
  const recovered = candidates.filter(({ missing, combinedTokens }) => missing.length === 1 &&
    combinedTokens.some((token) => oneTypo(missing[0], token, queryTokens.length > 1))
  ).sort((a, b) => b.score - a.score);
  if (!recovered.length) return { ranked, matches: ranked, partialMatches: [] };
  const matches = recovered.map(({ product }) => product);
  const recoveredProducts = new Set(matches);
  const partialMatches = ranked.filter((product) => !recoveredProducts.has(product));
  return { ranked: [...matches, ...partialMatches], matches, partialMatches };
}

export function rankSearchSellers(sellers: SellerProfile[], query: string): SellerProfile[] {
  const queryTokens = uniqueWords(query);
  if (!queryTokens.length) return [];

  return sellers
    .map((seller, index) => ({
      seller,
      index,
      score: fieldRelevance(seller.display_name, queryTokens) * 4 +
        fieldRelevance(seller.bio ?? "", queryTokens) * 2,
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ seller }) => seller);
}
