import assert from "node:assert/strict";
import { test } from "node:test";
import { changedTagBrand, listingCatalogTagKey, listingTagRemoval } from "../lib/listingCatalogTag.ts";

const current = { catalog_product_id: "test-product", catalog_variant_id: "test-variant" };
test("the owner chooses explicit removal of both current product and variant", () => {
  assert.deepEqual(listingTagRemoval(current, null), { state: "unchanged" });
  assert.deepEqual(listingTagRemoval(current, listingCatalogTagKey(current)), {
    state: "remove", patch: { catalog_product_id: null, catalog_variant_id: null },
  });
});
test("a different product or variant is never removed without a new deliberate choice", () => {
  const request = listingCatalogTagKey(current);
  assert.deepEqual(listingTagRemoval({ ...current, catalog_product_id: "other" }, request), { state: "tag-changed" });
  assert.deepEqual(listingTagRemoval({ ...current, catalog_variant_id: "other" }, request), { state: "tag-changed" });
  assert.deepEqual(listingTagRemoval({}, request), { state: "unchanged" });
});
test("only a meaningful brand change needs review of the linked product", () => {
  assert.equal(changedTagBrand(" Trail  Tools ", "trail tools"), false);
  assert.equal(changedTagBrand("Trail Tools", "Bench Tools"), true);
  assert.equal(changedTagBrand("Trail Tools", " "), true);
});
