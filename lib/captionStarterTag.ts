import { normalizeCatalogText } from "./catalogMatching.ts";

type Brand = { slug: string; name: string };
type Product = { brand: string; slug: string; name: string; model: string | null; category: string };

const words = (value: string) => normalizeCatalogText(value
  .normalize("NFKD").replace(/\p{M}/gu, "")
  // Do not treat a fractional model suffix as a word boundary.
  .replace(/(\d)[.,](?=\d)/g, "$1decimalpoint"));

export function indexStarterCaptionTags(brands: readonly Brand[], products: readonly Product[]) {
  const makers = new Map(brands.map((brand) => [brand.slug, brand]));
  return products.flatMap((product) => {
    const brand = makers.get(product.brand);
    const maker = brand && words(brand.name);
    if (!brand || !maker) return [];
    const phrases = [...new Set([product.name, product.model ?? ""].map(words)
      .filter((model) => model.length >= 4 && (model.includes(" ") || /\d/.test(model)) && model !== maker)
      .map((model) => model.startsWith(maker + " ") ? model : maker + " " + model))];
    return phrases.length ? [{ brand, product, phrases }] : [];
  });
}

export function findStarterCaptionTag(caption: string, index: ReturnType<typeof indexStarterCaptionTags>) {
  if (!caption.trim() || caption.length > 500) return null;
  // This is a literal local label match, not image recognition. Ambiguous
  // captions stay manual. It does not identify variants or catalog IDs.
  const humanText = caption.replace(/(?:https?:\/\/|www\.)\S+/gi, " ");
  const wanted = " " + words(humanText) + " ";
  let match: (typeof index)[number] | null = null;
  for (const candidate of index) {
    if (!candidate.phrases.some((phrase) => wanted.includes(" " + phrase + " "))) continue;
    if (match && (match.brand.slug !== candidate.brand.slug || match.product.slug !== candidate.product.slug)) return null;
    match = candidate;
  }
  return match && { brand: match.brand, product: match.product };
}
