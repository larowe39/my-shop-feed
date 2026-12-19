import assert from "node:assert/strict";
import { test } from "node:test";
import { authReturnTarget, authReturnTargetForRoute, sellerSignInHref, authOnboardingHref, afterAuthReturnHref } from "../lib/authReturn.ts";

const id = "96e697df-b35a-4521-8e88-b443335f4e20";
const target = { kind: "seller", id };

test("the seller target survives sign-in and required onboarding", () => {
  assert.deepEqual(sellerSignInHref(id.toUpperCase()), { pathname: "/sign-in", params: { seller: id } });
  assert.deepEqual(authReturnTargetForRoute(["seller", "[userId]"], { userId: id }), target);
  assert.deepEqual(authReturnTargetForRoute(["sign-in"], { seller: id }), target);
  assert.deepEqual(authOnboardingHref(target), { pathname: "/onboarding", params: { seller: id } });
  assert.deepEqual(authReturnTargetForRoute(["onboarding"], { seller: id }), target);
  assert.deepEqual(afterAuthReturnHref(target), { pathname: "/seller/[userId]", params: { userId: id } });
});

test("ambiguous or untrusted destination values do not navigate anywhere else", () => {
  assert.equal(authReturnTarget({ listing: id, seller: id }), null);
  assert.equal(authReturnTargetForRoute(["profile"], { seller: id }), null);
  for (const value of ["https://example.invalid", "//other.invalid", [id], id + "?next=/", "", undefined]) {
    assert.equal(authReturnTarget({ seller: value }), null);
    assert.equal(sellerSignInHref(value), "/sign-in");
    assert.equal(afterAuthReturnHref(authReturnTarget({ seller: value })), "/");
  }
});

test("existing listing return and required onboarding are unchanged", () => {
  const listing = { kind: "listing", id };
  assert.deepEqual(authReturnTargetForRoute(["[id]"], { id }), listing);
  assert.deepEqual(authReturnTargetForRoute(["sign-in"], { listing: id }), listing);
  assert.deepEqual(authOnboardingHref(listing), { pathname: "/onboarding", params: { listing: id } });
  assert.deepEqual(afterAuthReturnHref(listing), { pathname: "/[id]", params: { id } });
});
