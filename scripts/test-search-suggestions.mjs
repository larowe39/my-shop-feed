import assert from "node:assert/strict";
import test from "node:test";
import { suggestUnfollowedSellers, visibleBrandNames } from "../lib/searchSuggestions.ts";

const profile = (id) => ({ user_id: id, display_name: id });
const listings = (...ids) => ids.map((user_id) => ({ user_id }));
const profiles = Object.fromEntries(["a","b","c","d","e","f","g","h","stale"].map((id) => [id, profile(id)]));

test("seller suggestions use visible listing order, omit self and follows, and de-duplicate", () => {
  const input = listings("a", "h", "h", "b", null, "unknown", "e", "d", "c");
  const result = suggestUnfollowedSellers(input, profiles, "a", ["b"]);
  assert.deepEqual(result.map((seller) => seller.user_id), ["h", "e", "d", "c"]);
});

test("seller suggestions do not use cached profiles or rows with corrupt identity instead of visible listings", () => {
  const available = { a: profile("wrong"), b: profile("b"), stale: profile("stale") };
  assert.deepEqual(suggestUnfollowedSellers(listings("a", "b"), available, undefined, []), [available.b]);
});

test("guest seller suggestions are bounded after deduplicating", () => {
  const result = suggestUnfollowedSellers(listings("h", "h", "g", "f", "e", "d", "c", "b", "a"), profiles, null, []);
  assert.deepEqual(result.map((seller) => seller.user_id), ["h", "g", "f", "e", "d", "c"]);
});

test("brand names merge case and edge whitespace without conflating accents or punctuation", () => {
  const brands = ["  ALL ", "all", " ", "Café & Field", "CAFÉ & FIELD", "Cafe & Field", "Cafe Field", "Studio %20"];
  assert.deepEqual(visibleBrandNames(brands.map((brand) => ({ brand }))), [
    "ALL", "Café & Field", "Cafe & Field", "Cafe Field", "Studio %20",
  ]);
});


test("brand suggestions ignore missing metadata without hiding real brand names", () => {
  assert.deepEqual(visibleBrandNames([{ brand: null }, {}, { brand: "" }, { brand: " Field & Forge " },
    { brand: "field & forge" }, { brand: "Maker Co." }]), ["Field & Forge", "Maker Co."]);
});
