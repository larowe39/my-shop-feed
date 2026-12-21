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

test("a verified choice excludes starter suggestions and unparseable IDs", async () => {
  const { catalogTagChoice } = await import("../lib/listingCatalogTag.ts");
  const brand = { name: "  Workshop " };
  const product = { id: "00000000-0000-4000-8000-000000000045", name: "Speaker", category: "electronics" };
  assert.equal(catalogTagChoice(brand, { ...product, id: null }), null);
  assert.equal(catalogTagChoice(brand, { ...product, id: "not-a-product" }), null);
  assert.equal(catalogTagChoice(null, product), null);
  assert.deepEqual(catalogTagChoice(brand, product), {
    id: product.id, brand: "Workshop", name: product.name, category: product.category,
  });
});

test("adding a verified tag only applies to an untagged listing and is not replayed after confirmation", async () => {
  const { listingTagAttachment } = await import("../lib/listingCatalogTag.ts");
  const draft = { id: "00000000-0000-4000-8000-000000000045", brand: "Workshop", name: "Speaker", category: null };
  assert.deepEqual(listingTagAttachment({}, draft), {
    state: "attach", patch: { catalog_product_id: draft.id, catalog_variant_id: null },
  });
  assert.deepEqual(listingTagAttachment(current, draft), { state: "tag-changed" });
  assert.deepEqual(listingTagAttachment({ catalog_product_id: draft.id, catalog_variant_id: "other" }, draft), { state: "tag-changed" });
  assert.deepEqual(listingTagAttachment({ catalog_product_id: draft.id, catalog_variant_id: null }, draft), { state: "unchanged" });
});
