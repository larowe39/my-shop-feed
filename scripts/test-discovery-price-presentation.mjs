import assert from "node:assert/strict";
import { test } from "node:test";
import { discoveryPriceLabel, canSortDiscoveryPrices } from "../lib/discoveryPricePresentation.ts";

test("photo-led cards and browsing do not promote existing listing prices", () => {
  const original = [{ price: "198.45" }, { price: "99" }];
  assert.equal(discoveryPriceLabel(original[0].price, true), null);
  assert.equal(canSortDiscoveryPrices(original, true), false);
  assert.deepEqual(original, [{ price: "198.45" }, { price: "99" }]);
});

test("legacy price presentation remains available in the legacy view", () => {
  assert.equal(discoveryPriceLabel("198.45", false), "$198.45");
  assert.equal(canSortDiscoveryPrices([{ price: "198.45" }, { price: "99" }], false), true);
  assert.equal(discoveryPriceLabel(" ", false), null);
  assert.equal(canSortDiscoveryPrices([{ price: null }], false), false);
});
