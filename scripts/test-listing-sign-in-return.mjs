import assert from "node:assert/strict";
import { test } from "node:test";
import { afterListingSignInHref, listingAwareOnboardingHref, listingIdForOnboardingRoute, listingSignInHref, listingSignInReturnId, listingGalleryReturn } from "../lib/listingSignInReturn.ts";
import { authReturnTarget, authReturnTargetForRoute, authOnboardingHref, afterAuthReturnHref } from "../lib/authReturn.ts";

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

const tag = "96e697df-b35a-4521-8e88-b443335f4e21";
const origin = "96e697df-b35a-4521-8e88-b443335f4e22";
test("gallery IDs round-trip through sign-in and required onboarding", () => {
  const gallery = listingGalleryReturn(tag, origin);
  const params = { listing: id, galleryTag: tag, galleryOrigin: origin };
  const target = { kind: "listing", id, gallery };
  assert.deepEqual(listingSignInHref(id, gallery), { pathname: "/sign-in", params });
  assert.deepEqual(authReturnTarget(params), target);
  assert.deepEqual(authReturnTargetForRoute(["[id]"], { id, galleryTag: tag, galleryOrigin: origin }), target);
  assert.deepEqual(authOnboardingHref(target), { pathname: "/onboarding", params });
  assert.deepEqual(afterAuthReturnHref(authReturnTargetForRoute(["onboarding"], params)),
    { pathname: "/[id]", params: { id, galleryTag: tag, galleryOrigin: origin } });
});
test("gallery IDs cannot introduce a redirect or alter another intent", () => {
  assert.deepEqual(authReturnTarget({ listing: id, galleryTag: "//example.invalid", galleryOrigin: origin }), { kind: "listing", id });
  assert.deepEqual(authReturnTarget({ listing: id, galleryTag: [tag], galleryOrigin: origin }), { kind: "listing", id });
  assert.deepEqual(authReturnTarget({ search: "1", galleryTag: tag, galleryOrigin: origin }), { kind: "search" });
  assert.deepEqual(afterAuthReturnHref(authReturnTarget({ listing: id, galleryTag: tag, galleryOrigin: "/other" })),
    { pathname: "/[id]", params: { id } });
});

test("a supported older Discover photo resumes its signed-in detail after account setup", () => {
  const target = { kind: "listing", id, fromDiscover: true };
  const params = { listing: id, fromDiscover: "1" };
  assert.deepEqual(authReturnTargetForRoute(["[id]"], { id, fromDiscover: "1" }), target);
  assert.deepEqual(authReturnTargetForRoute(["sign-in"], params), target);
  assert.deepEqual(authOnboardingHref(target), { pathname: "/onboarding", params });
  assert.deepEqual(afterAuthReturnHref(authReturnTargetForRoute(["onboarding"], params)),
    { pathname: "/[id]", params: { id, fromDiscover: "1" } });
});
test("Discover return accepts only its exact flag and does not override an explicit gallery", () => {
  for (const fromDiscover of [true, "true", ["1"], "", "//external.invalid"]) {
    assert.deepEqual(authReturnTarget({ listing: id, fromDiscover }), { kind: "listing", id });
  }
  assert.deepEqual(authReturnTarget({ search: "1", fromDiscover: "1" }), { kind: "search" });
  assert.equal(authReturnTarget({ listing: "//external.invalid", fromDiscover: "1" }), null);
  assert.deepEqual(authReturnTarget({ listing: id, fromDiscover: "1", galleryTag: tag }),
    { kind: "listing", id, gallery: { tag } });
});
