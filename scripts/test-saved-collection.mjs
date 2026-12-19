import assert from "node:assert/strict";
import { test } from "node:test";
import { filterSavedCollection, orderSavedProducts, sortSavedMatches, savedCollectionCategories } from "../lib/savedCollection.ts";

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

test("keeps only the explicitly selected empty category in the visible filter choices", () => {
  assert.deepEqual(savedCollectionCategories([lamp], "accessories").map(({ id }) => id), ["home", "accessories"]);
  assert.deepEqual(savedCollectionCategories([lamp], "unknown").map(({ id }) => id), ["home"]);
  assert.deepEqual(filterSavedCollection([lamp], "", "accessories"), []);
});

test("Saved follows bookmark order and skips duplicate or unavailable ids", () => {
  const products = [{ id: "old-listing" }, { id: "new-listing" }, { id: "never-saved" }];
  assert.deepEqual(orderSavedProducts(products, ["old-listing", "hidden", "old-listing", "new-listing"]),
    [{ id: "old-listing" }, { id: "new-listing" }]);
  assert.deepEqual(orderSavedProducts(products, ["new-listing", "old-listing"]),
    [{ id: "new-listing" }, { id: "old-listing" }]);
});

test("price sorting keeps unavailable prices last in either direction", () => {
  const products = [
    { id: "unknown", price: null },
    { id: "low", price: "0" },
    { id: "high", price: "$1,200.50" },
    { id: "invalid", price: "from 20" },
    { id: "tie", price: "1200.50" },
  ];
  const ids = (items) => items.map((row) => row.id);
  assert.deepEqual(ids(sortSavedMatches(products, "price_low")), ["low", "high", "tie", "unknown", "invalid"]);
  assert.deepEqual(ids(sortSavedMatches(products, "price_high")), ["high", "tie", "low", "unknown", "invalid"]);
  assert.equal(sortSavedMatches(products, "recent"), products);
});
