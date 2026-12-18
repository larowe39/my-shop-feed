import assert from "node:assert/strict";
import { test } from "node:test";
import { canShowSellerListing } from "../lib/sellerListingVisibility.ts";

const blocked = new Set(["blocked"]);
const viewer = "buyer";

test("once verified, only the blocked seller's listings are hidden", () => {
  assert.equal(canShowSellerListing("blocked", viewer, "ready", blocked), false);
  assert.equal(canShowSellerListing("another", viewer, "ready", blocked), true);
  assert.equal(canShowSellerListing(viewer, viewer, "ready", blocked), true);
  assert.equal(canShowSellerListing(null, viewer, "ready", blocked), true);
  assert.equal(canShowSellerListing("blocked", viewer, "ready", new Set()), true);
});

test("signed-in unknown state pauses other sellers but not the viewer's own or unowned listings", () => {
  for (const status of ["loading", "error"]) {
    assert.equal(canShowSellerListing("blocked", viewer, status, blocked), false);
    assert.equal(canShowSellerListing("another", viewer, status, blocked), false);
    assert.equal(canShowSellerListing(viewer, viewer, status, blocked), true);
    assert.equal(canShowSellerListing(undefined, viewer, status, blocked), true);
  }
});

test("a signed-out viewer does not inherit the previous account's block list", () => {
  assert.equal(canShowSellerListing("blocked", null, "signed_out", blocked), true);
});
