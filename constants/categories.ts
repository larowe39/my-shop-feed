import type { Product } from "../hooks/ProductsContext";
import { FOOD_DRINK_DEPARTMENT, FOOD_DRINK_DISCOVERY_PILOT, isDiscoveryCategoryVisible } from "../lib/discoveryTaxonomy.ts";
import { listingMediaPolicy } from "../lib/listingMediaPolicy.ts";

export type CategoryItem = {
  id: string;
  name: string;
  subtitle: string;
  imageUrl: string;
  keywords: string[];
};

export const CATEGORIES: CategoryItem[] = [
  {
    id: "fashion",
    name: "Fashion",
    subtitle: "Apparel, streetwear & outerwear",
    imageUrl:
      "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=800&q=80",
    keywords: [
      "fashion",
      "hoodies",
      "hoodie",
      "apparel",
      "clothing",
      "streetwear",
      "shirt",
      "shirts",
      "t-shirt",
      "tshirt",
      "pants",
      "jacket",
      "jackets",
      "outerwear",
      "tops",
      "sweater",
      "sweatshirt",
      "denim",
      "jeans",
      "vintage",
    ],
  },
  {
    id: "shoes",
    name: "Shoes",
    subtitle: "Sneakers, boots & footwear",
    imageUrl:
      "https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&w=800&q=80",
    keywords: [
      "shoes",
      "shoe",
      "sneakers",
      "sneaker",
      "footwear",
      "boots",
      "boot",
      "kicks",
      "runners",
      "loafers",
      "sandals",
      "slides",
    ],
  },
  {
    id: "watches",
    name: "Watches",
    subtitle: "Timepieces, luxury & vintage",
    imageUrl:
      "https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=800&q=80",
    keywords: [
      "watches",
      "watch",
      "timepiece",
      "timepieces",
      "horology",
      "chronograph",
      "diver",
      "automatic",
    ],
  },
  {
    id: "automotive",
    name: "Automotive",
    subtitle: "Vehicles, parts & garage gear",
    imageUrl:
      "https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=800&q=80",
    keywords: [
      "automotive",
      "auto",
      "car",
      "cars",
      "motorcycle",
      "moto",
      "vehicle",
      "vehicles",
      "parts",
      "racing",
      "garage",
    ],
  },
  {
    id: "home",
    name: "Home",
    subtitle: "Living, interior & decor",
    imageUrl:
      "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=800&q=80",
    keywords: [
      "home",
      "interior",
      "decor",
      "furniture",
      "living",
      "kitchen",
      "art",
      "lighting",
      "architecture",
      "ceramics",
    ],
  },
  {
    id: "electronics",
    name: "Electronics",
    subtitle: "Audio, gadgets & tech essentials",
    imageUrl:
      "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80",
    keywords: [
      "electronics",
      "tech",
      "audio",
      "gadgets",
      "gadget",
      "headphones",
      "earbuds",
      "speakers",
      "speaker",
      "camera",
      "keyboard",
      "computer",
      "phone",
      "phones",
      "smartphone",
      "smartphones",
    ],
  },
  {
    id: "outdoors",
    name: "Outdoors",
    subtitle: "Trail, camp & adventure gear",
    imageUrl:
      "https://images.unsplash.com/photo-1501555088652-021faa106b9b?auto=format&fit=crop&w=800&q=80",
    keywords: [
      "outdoors",
      "outdoor",
      "camping",
      "camp",
      "hiking",
      "hike",
      "trail",
      "climbing",
      "adventure",
      "backpacking",
      "trekking",
    ],
  },
  {
    id: "beauty",
    name: "Beauty",
    subtitle: "Skincare, grooming & fragrance",
    imageUrl:
      "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=80",
    keywords: [
      "beauty",
      "skincare",
      "grooming",
      "fragrance",
      "cologne",
      "perfume",
      "cosmetics",
      "wellness",
      "body",
    ],
  },
  {
    id: "fitness",
    name: "Fitness",
    subtitle: "Activewear, equipment & training",
    imageUrl:
      "https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=800&q=80",
    keywords: [
      "fitness",
      "gym",
      "workout",
      "training",
      "activewear",
      "sports",
      "sport",
      "athletic",
      "running",
      "exercise",
      "weights",
    ],
  },
  {
    id: "accessories",
    name: "Accessories",
    subtitle: "Bags, eyewear & jewelry",
    imageUrl:
      "https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=800&q=80",
    keywords: [
      "accessories",
      "accessory",
      "bags",
      "bag",
      "tote",
      "backpack",
      "jewelry",
      "wallet",
      "sunglasses",
      "eyewear",
      "glasses",
      "hat",
      "hats",
      "cap",
      "belt",
      "belts",
    ],
  },
  ...(FOOD_DRINK_DISCOVERY_PILOT ? [{
    id: FOOD_DRINK_DEPARTMENT,
    name: "Food & Drink",
    subtitle: "Pantry finds, snacks & drinks",
    imageUrl: "",
    keywords: ["food and drink", "beverage", "beverages", "energy drink", "energy drinks"],
  }] : []),
];

function normalizeCategoryLabel(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function matchProductCategory(
  productCategory: string | undefined | null,
  targetCategorySlugOrName: string
): boolean {
  const target = normalizeCategoryLabel(targetCategorySlugOrName);
  // View All is not a named department; include uncategorized listings too.
  if (target === "all") return true;
  const label = normalizeCategoryLabel(productCategory);
  if (!label || !target) return false;
  if (label === target) return true;

  const curated = CATEGORIES.find((category) =>
    normalizeCategoryLabel(category.id) === target || normalizeCategoryLabel(category.name) === target
  );
  if (!curated) return false;

  // Compare complete normalized words/phrases: "car" must not match
  // "carpet", and "art" must not match "smartphones".
  const padded = ` ${label} `;
  return [curated.id, curated.name, ...curated.keywords].some((alias) =>
    padded.includes(` ${normalizeCategoryLabel(alias)} `)
  );
}

// Product metadata may contain a seller's label, not a department slug.
// Only link a listing to a single department we actually show in Discovery.
export function resolveListingDepartment(value: string | null | undefined): CategoryItem | undefined {
  const label = normalizeCategoryLabel(value);
  if (!label) return undefined;
  const visible = CATEGORIES.filter(({ id }) => isDiscoveryCategoryVisible(id));
  const exact = visible.find(({ id, name }) => normalizeCategoryLabel(id) === label || normalizeCategoryLabel(name) === label);
  if (exact) return exact;
  const matches = visible.filter(({ id }) => matchProductCategory(value, id));
  return matches.length === 1 ? matches[0] : undefined;
}

export function getCategoryInfo(slugOrName: string): CategoryItem {
  const normalized = (slugOrName ?? "").trim().toLowerCase();
  const found = CATEGORIES.find(
    (c) =>
      c.id.toLowerCase() === normalized ||
      c.name.toLowerCase() === normalized
  );
  if (found) return found;

  const displayName = slugOrName
    ? slugOrName.charAt(0).toUpperCase() + slugOrName.slice(1)
    : "Category";

  return {
    id: normalized || "category",
    name: displayName,
    subtitle: "Curated collection",
    imageUrl:
      "https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=800&q=80",
    keywords: [normalized],
  };
}

export function publicDiscoveryDisplaysPost(post: Pick<Product, "category" | "moderation">): boolean {
  // This browse rule does not remove pending posts from the owner's profile.
  if (FOOD_DRINK_DISCOVERY_PILOT && matchProductCategory(post.category, FOOD_DRINK_DEPARTMENT)) {
    return post.moderation?.status === "approved" && listingMediaPolicy(post.moderation) === "visible";
  }
  return true;
}

export function categoryDisplaysPost(post: Pick<Product, "category" | "moderation">, categoryId: string): boolean {
  return matchProductCategory(post.category, categoryId) && publicDiscoveryDisplaysPost(post);
}

export function getCategoryProductCount(
  products: Product[],
  categoryId: string
): number {
  return products.filter((p) => categoryDisplaysPost(p, categoryId)).length;
}
