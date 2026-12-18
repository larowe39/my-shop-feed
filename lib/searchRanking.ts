import type { Product, SellerProfile } from "../hooks/ProductsContext";

export function normalizeSearchQuery(value: string): string {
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

function fieldRelevance(field: string, queryTokens: string[]): number {
  const fieldTokens = uniqueWords(field);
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

export function rankSearchProducts(products: Product[], query: string): Product[] {
  const queryTokens = uniqueWords(query);
  if (!queryTokens.length) return [];

  const candidates = products.map((product, index) => {
    const title = normalizeSearchQuery(product.title);
    const brand = normalizeSearchQuery(product.brand);
    const category = normalizeSearchQuery(product.category);
    const catalogTerms = (product.catalog_search_terms ?? []).join(" ");
    const normalizedQuery = queryTokens.join(" ");
    const combinedTokens = uniqueWords(`${brand} ${title} ${catalogTerms}`);
    const missing = queryTokens.filter((queryToken) =>
      !combinedTokens.some((fieldToken) => containsToken(fieldToken, queryToken))
    );
    const matchedTokenCount = queryTokens.length - missing.length;
    if (!matchedTokenCount) return { product, score: 0, missing, combinedTokens };

    let score = matchedTokenCount * 180;
    if (title === normalizedQuery) score += 1000;
    if (`${brand} ${title}` === normalizedQuery) score += 1200;
    if (brand === normalizedQuery) score += 700;
    score += fieldRelevance(title, queryTokens) * 4;
    score += fieldRelevance(brand, queryTokens) * 5;
    score += fieldRelevance(catalogTerms, queryTokens) * 3;
    score += fieldRelevance(category, queryTokens);

    if (queryTokens.every((queryToken) => uniqueWords(title).includes(queryToken))) score += 300;

    // Feed position can break ties among textual matches, but never create a result.
    score += (products.length - index) / Math.max(1, products.length);
    return { product, score, missing, combinedTokens };
  });

  const literal = candidates.filter(({ score }) => score > 0).sort((a, b) => b.score - a.score);
  if (queryTokens.length > 8 || literal.some(({ missing }) => missing.length === 0)) {
    return literal.map(({ product }) => product);
  }

  // Only recover a typo if no listing covers every query word literally.
  // Multi-word searches still require every other word to match unchanged.
  const recovered = candidates.filter(({ missing, combinedTokens }) => missing.length === 1 &&
    combinedTokens.some((token) => oneTypo(missing[0], token, queryTokens.length > 1))
  ).sort((a, b) => b.score - a.score);
  const recoveredProducts = new Set(recovered.map(({ product }) => product));
  return [...recovered, ...literal.filter(({ product }) => !recoveredProducts.has(product))]
    .map(({ product }) => product);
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
