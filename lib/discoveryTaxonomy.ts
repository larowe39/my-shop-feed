export const CURATED_DISCOVERY_CATEGORY_SLUGS = [
  "fashion",
  "shoes",
  "watches",
  "automotive",
  "home",
  "outdoors",
  "beauty",
  "fitness",
  "accessories",
  "electronics",
] as const;

export const FOOD_DRINK_DISCOVERY_PILOT = process.env.EXPO_PUBLIC_PENCHANT_FOOD_DRINK_DISCOVERY === "1";
export const FOOD_DRINK_DEPARTMENT = "food-drink";

export function isCuratedTasteCategory(slug: string): boolean {
  return CURATED_DISCOVERY_CATEGORY_SLUGS.includes(slug.trim().toLowerCase() as (typeof CURATED_DISCOVERY_CATEGORY_SLUGS)[number]);
}

export function isDiscoveryCategoryVisible(slug: string): boolean {
  return isCuratedTasteCategory(slug) ||
    (FOOD_DRINK_DISCOVERY_PILOT && slug.trim().toLowerCase() === FOOD_DRINK_DEPARTMENT);
}
