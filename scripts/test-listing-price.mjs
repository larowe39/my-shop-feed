import test from "node:test";
import assert from "node:assert/strict";
import { comparableListingPrice, displayListingPrice, hasSortableListingPrices, sortListingsByPrice } from "../lib/listingPrice.ts";

test("formats exact dollar text consistently without changing stored values", () => {
  for (const [input, expected] of [
    ["$ 1,299.5", "$1,299.50"], ["29", "$29.00"], ["0005.001", "$5.001"],
    [0, "$0.00"], [null, null], [" ", null],
  ]) assert.equal(displayListingPrice(input), expected);
});

test("retains legacy labels and avoids treating them as dollars for sorting", () => {
  for (const value of ["€35", "Contact seller", "12,2", "3-5"]) {
    assert.equal(displayListingPrice(value), value);
    assert.equal(comparableListingPrice(value), null);
  }
  assert.equal(comparableListingPrice("$1,299.5"), 1299.5);
  assert.equal(comparableListingPrice(0), 0);
});

test("only exposes price ordering for a collection with a comparable amount", () => {
  assert.equal(hasSortableListingPrices([]), false);
  assert.equal(hasSortableListingPrices([{ price: 0 }]), false);
  assert.equal(hasSortableListingPrices([{ price: "€35" }, { price: null }]), false);
  assert.equal(hasSortableListingPrices([{ price: 0 }, { price: null }]), true);
});

test("price order keeps tied and unknown listing order without mutating the source", () => {
  const listings = [
    { id: "contact", price: "Contact seller" },
    { id: "eighty", price: "80" },
    { id: "first-tie", price: "12.50" },
    { id: "second-tie", price: "$12.50" },
    { id: "unknown", price: null },
  ];
  const ids = (rows) => rows.map((row) => row.id);
  assert.deepEqual(ids(sortListingsByPrice(listings, "price_low")), ["first-tie", "second-tie", "eighty", "contact", "unknown"]);
  assert.deepEqual(ids(sortListingsByPrice(listings, "price_high")), ["eighty", "first-tie", "second-tie", "contact", "unknown"]);
  assert.deepEqual(ids(listings), ["contact", "eighty", "first-tie", "second-tie", "unknown"]);
});
