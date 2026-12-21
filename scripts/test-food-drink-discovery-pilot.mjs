import assert from "node:assert/strict";
import test from "node:test";
import { CATEGORIES, matchProductCategory, resolveListingDepartment } from "../constants/categories.ts";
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
