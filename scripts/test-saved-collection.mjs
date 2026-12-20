import assert from "node:assert/strict";
import { test } from "node:test";
import { filterSavedCollection, prepareSavedCollectionFilter, orderSavedProducts, sortSavedMatches, savedCollectionCategories } from "../lib/savedCollection.ts";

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

test("Saved opt-in finds approved captions only inside the visible bookmarks and category", () => {
  const base = { ...lamp, image_url: "https://photos.example.invalid/linen.png", caption: "The brûlée lamp beside the vise." };
  const approved = { ...base, moderation: { status: "approved" } };
  const pending = { ...base, id: "pending", moderation: { status: "pending" } };
  const covered = { ...base, id: "covered", moderation: { status: "approved", is_blurred: true } };
  const hidden = { ...base, id: "hidden", moderation: { status: "approved", is_hidden: true } };
  const privatePhoto = { ...approved, id: "private", image_url: "https://vmyxehlsuxkgfebbbzmv.supabase.co/storage/v1/object/public/product-images/example/photo.jpg" };
  const noPhoto = { ...approved, id: "missing-photo", image_url: null };
  const candidate = [approved, pending, covered, hidden, privatePhoto, noPhoto, bag];
  const captionSearch = { includeApprovedCaptions: true };
  assert.deepEqual(filterSavedCollection(candidate, "brulee vise", "home", captionSearch), [approved]);
  assert.deepEqual(filterSavedCollection(candidate, "brulee vise", "accessories", captionSearch), []);
  assert.deepEqual(filterSavedCollection(candidate.slice(1), "brulee vise", "all", captionSearch), []);
  assert.deepEqual(filterSavedCollection(candidate, "brulee vise", "all"), []);
  assert.deepEqual(filterSavedCollection(candidate, "", "all", captionSearch), candidate);
  assert.deepEqual(filterSavedCollection(candidate, "cafe", "all", captionSearch), [bag]);
});

test("prepared Saved search can be reused without carrying a withdrawn caption across snapshots", () => {
  const approved = { ...lamp, image_url: "https://images.example.invalid/lamp.png",
    caption: "warm glow over the vise", moderation: { status: "approved" } };
  const before = prepareSavedCollectionFilter([approved, bag], "all", { includeApprovedCaptions: true });
  assert.deepEqual(before("warm glow"), [approved]);
  assert.deepEqual(before("trail"), [bag]);
  const withdrawn = { ...approved, moderation: { status: "approved", is_blurred: true } };
  const after = prepareSavedCollectionFilter([withdrawn, bag], "all", { includeApprovedCaptions: true });
  assert.deepEqual(after("warm glow"), []);
  assert.deepEqual(after("reading lamp"), [withdrawn]);
  assert.deepEqual(after("trail"), [bag]);
});
