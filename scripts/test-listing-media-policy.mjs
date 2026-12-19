import assert from "node:assert/strict";
import test from "node:test";
import { listingMediaPolicy } from "../lib/listingMediaPolicy.ts";

test("listing media respects both status and flags and gives hidden precedence", () => {
  assert.equal(listingMediaPolicy(null), "visible");
  assert.equal(listingMediaPolicy({ status: "approved" }), "visible");
  assert.equal(listingMediaPolicy({ status: "blurred", is_blurred: false }), "covered");
  assert.equal(listingMediaPolicy({ status: "approved", is_blurred: true }), "covered");
  assert.equal(listingMediaPolicy({ status: "hidden", is_hidden: false, is_blurred: true }), "hidden");
  assert.equal(listingMediaPolicy({ status: "blurred", is_hidden: true }), "hidden");
});
