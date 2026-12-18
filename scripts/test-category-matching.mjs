import assert from "node:assert/strict";
import { test } from "node:test";
import { matchProductCategory } from "../constants/categories.ts";

test("curated categories match full aliases without accidental substrings", () => {
  for (const [label, department] of [
    ["  BAGs ", "Accessories"],
    ["trail / hiking equipment", "Outdoors"],
    ["Ceramic Art", "Home"],
    ["SMARTPHONES", "electronics"],
    ["auto-parts", "Automotive"],
  ]) assert.equal(matchProductCategory(label, department), true, label);

  for (const [label, department] of [
    ["smartphones", "Home"],
    ["carpet", "Automotive"],
    ["  ", "Accessories"],
    [null, "Home"],
    ["Bags", ""],
    ["carpet", "car"],
  ]) assert.equal(matchProductCategory(label, department), false, String(label));
});

test("View All includes listings even without a category", () => {
  for (const label of [null, undefined, "", "  ", "Bags"]) {
    assert.equal(matchProductCategory(label, " All "), true);
  }
});
