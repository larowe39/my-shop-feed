import assert from "node:assert/strict";
import test from "node:test";
import { CATEGORIES, categoryDisplaysPost, getCategoryProductCount, matchProductCategory, resolveListingDepartment } from "../constants/categories.ts";
import { CURATED_DISCOVERY_CATEGORY_SLUGS, isDiscoveryCategoryVisible } from "../lib/discoveryTaxonomy.ts";
import { getOnboardingCategories, normalizeOnboardingCategoryIds } from "../lib/tasteOnboarding.ts";

test("Food & Drink is an opt-in browse department but never changes the server-backed setup choices", () => {
  const enabled = process.env.EXPO_PUBLIC_PENCHANT_FOOD_DRINK_DISCOVERY === "1";
  assert.equal(isDiscoveryCategoryVisible("food-drink"), enabled);
  assert.equal(CATEGORIES.some(c => c.id === "food-drink"), enabled);
  assert.equal(resolveListingDepartment("Food & Drink")?.id, enabled ? "food-drink" : undefined);
  assert.equal(resolveListingDepartment("Beverages")?.id, enabled ? "food-drink" : undefined);
  assert.equal(matchProductCategory("Energy Drinks", "food-drink"), enabled);
  assert.equal(matchProductCategory("Drinkware", "food-drink"), false);
  assert.deepEqual(getOnboardingCategories().map(c => c.id).sort(), [...CURATED_DISCOVERY_CATEGORY_SLUGS].sort());
  assert.deepEqual(normalizeOnboardingCategoryIds(["food-drink", "Home"]), ["home"]);
});

test("pilot Food & Drink filters and counts agree on what viewers can browse", () => {
  const enabled = process.env.EXPO_PUBLIC_PENCHANT_FOOD_DRINK_DISCOVERY === "1";
  const rows = [
    { category: "food-drink", moderation: { status: "approved" } },
    { category: "food-drink", moderation: { status: "approved", is_blurred: true } },
    { category: "food-drink", moderation: { status: "pending" } },
    { category: "food-drink", moderation: null },
    { category: "home", moderation: null },
  ];
  const visible = rows.filter(row => categoryDisplaysPost(row, "food-drink"));
  assert.deepEqual(visible, enabled ? [rows[0]] : rows.slice(0, 4));
  assert.equal(getCategoryProductCount(rows, "food-drink"), visible.length);
  assert.equal(categoryDisplaysPost(rows[2], "all"), !enabled);
  assert.equal(categoryDisplaysPost(rows[4], "home"), true);
});
