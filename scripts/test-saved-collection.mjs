import assert from "node:assert/strict";
import { test } from "node:test";
import { filterSavedCollection, orderSavedProducts, savedCollectionCategories } from "../lib/savedCollection.ts";

const bag = { id: "bag", title: "Café Trail Pack", brand: "Field Company", category: "Bags" };
const lamp = { id: "lamp", title: "Reading Lamp", brand: "Room Company", category: "Home" };
const uncategorized = { id: "other", title: "Desk Object", brand: "Room Company", category: null };
const saved = [bag, lamp, uncategorized];

test("default collection preserves order and uncategorized items", () => {
  assert.deepEqual(filterSavedCollection(saved, "", "all"), saved);
  assert.deepEqual(filterSavedCollection(saved, "  ...  ", "all"), saved);
  assert.deepEqual(savedCollectionCategories(saved).map(({ id }) => id), ["home", "accessories"]);
});

test("search and category intersect only within the supplied saved items", () => {
  assert.deepEqual(filterSavedCollection(saved, "cafe", "all"), [bag]);
  assert.deepEqual(filterSavedCollection(saved, "lampp", "home"), [lamp]);
  assert.deepEqual(filterSavedCollection(saved, "trail", "home"), []);
  assert.deepEqual(filterSavedCollection([lamp], "cafe trail pack", "all"), []);
  assert.deepEqual(savedCollectionCategories([lamp]).map(({ id }) => id), ["home"]);
  assert.deepEqual(filterSavedCollection([], "cafe", "all"), []);
});

test("Saved follows bookmark order and skips duplicate or unavailable ids", () => {
  const products = [{ id: "old-listing" }, { id: "new-listing" }, { id: "never-saved" }];
  assert.deepEqual(orderSavedProducts(products, ["old-listing", "hidden", "old-listing", "new-listing"]),
    [{ id: "old-listing" }, { id: "new-listing" }]);
  assert.deepEqual(orderSavedProducts(products, ["new-listing", "old-listing"]),
    [{ id: "new-listing" }, { id: "old-listing" }]);
});
