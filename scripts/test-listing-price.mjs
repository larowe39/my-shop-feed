import test from "node:test";
import assert from "node:assert/strict";
import { comparableListingPrice, displayListingPrice } from "../lib/listingPrice.ts";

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
