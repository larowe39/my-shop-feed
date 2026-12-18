import assert from "node:assert/strict";
import { test } from "node:test";
import { afterListingSignInHref, listingAwareOnboardingHref, listingIdForOnboardingRoute, listingSignInHref, listingSignInReturnId } from "../lib/listingSignInReturn.ts";

const id = "96e697df-b35a-4521-8e88-b443335f4e20";
test("the sign-in return is one validated internal product route", () => {
  assert.equal(listingSignInReturnId(id.toUpperCase()), id);
  assert.deepEqual(listingSignInHref(id), { pathname: "/sign-in", params: { listing: id } });
  assert.deepEqual(afterListingSignInHref(id), { pathname: "/[id]", params: { id } });
});
test("malformed return input cannot choose another route or origin", () => {
  for (const value of [undefined, [], [id], [id, id], "", id + "\n", " " + id, "/" + id, id + "?next=//example.com",
    "//example.com", "https://example.com/", "%2f%2fexample.com", "penchant://" + id, "../" + id]) {
    assert.equal(listingSignInReturnId(value), null);
    assert.equal(listingSignInHref(value), "/sign-in");
    assert.equal(afterListingSignInHref(value), "/");
  }
});

test("required onboarding preserves only a listing UUID from an approved route", () => {
  assert.equal(listingIdForOnboardingRoute("[id]", { id }), id);
  for (const segment of ["sign-in", "onboarding"]) {
    assert.equal(listingIdForOnboardingRoute(segment, { listing: id }), id);
  }
  assert.equal(listingIdForOnboardingRoute("profile", { listing: id }), null);
  assert.equal(listingIdForOnboardingRoute("onboarding", { listing: [id, id] }), null);
  assert.deepEqual(listingAwareOnboardingHref(id), { pathname: "/onboarding", params: { listing: id } });
  assert.equal(listingAwareOnboardingHref("https://example.invalid/"), "/onboarding");
});
