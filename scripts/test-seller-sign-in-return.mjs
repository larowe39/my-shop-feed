import { collectionSignInHref } from "../lib/authReturn.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { authReturnTarget, authReturnTargetForRoute, sellerSignInHref, searchSignInHref, uploadSignInHref, historySignInHref, profileSignInHref, authOnboardingHref, afterAuthReturnHref } from "../lib/authReturn.ts";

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
  assert.deepEqual(authReturnTargetForRoute(["profile"], { seller: id }), { kind: "profile" });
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

test("the Studio return is a single allowed destination through sign-in and onboarding", () => {
  const upload = { kind: "upload" };
  assert.deepEqual(uploadSignInHref, { pathname: "/sign-in", params: { upload: "1" } });
  assert.deepEqual(authReturnTargetForRoute(["(tabs)", "upload"], {}), upload);
  assert.deepEqual(authReturnTargetForRoute(["sign-in"], { upload: "1" }), upload);
  assert.deepEqual(authOnboardingHref(upload), { pathname: "/onboarding", params: { upload: "1" } });
  assert.deepEqual(authReturnTargetForRoute(["onboarding"], { upload: "1" }), upload);
  assert.equal(afterAuthReturnHref(upload), "/upload");
  for (const value of ["/upload", "//example.invalid", ["1"], 1, true]) {
    assert.equal(authReturnTarget({ upload: value }), null);
  }
  assert.equal(authReturnTarget({ upload: "1", seller: id }), null);
});

test("history has a fixed return destination and cannot carry an arbitrary path", () => {
  const history = { kind: "history" };
  assert.deepEqual(historySignInHref, { pathname: "/sign-in", params: { history: "1" } });
  assert.deepEqual(authReturnTargetForRoute(["recently-viewed"], {}), history);
  assert.deepEqual(authOnboardingHref(history), { pathname: "/onboarding", params: { history: "1" } });
  assert.deepEqual(authReturnTargetForRoute(["onboarding"], { history: "1" }), history);
  assert.equal(afterAuthReturnHref(history), "/recently-viewed");
  assert.equal(authReturnTarget({ history: ["1"] }), null);
  assert.equal(authReturnTarget({ history: "/external" }), null);
  assert.equal(authReturnTarget({ history: "1", upload: "1" }), null);
});


test("Following resumes only through an explicit unambiguous signal", () => {
  const target = authReturnTarget({ following: "1" });
  assert.deepEqual(target, { kind: "following" });
  assert.deepEqual(authReturnTargetForRoute(["(tabs)", "index"], { following: "1" }), target);
  assert.deepEqual(authReturnTargetForRoute(["onboarding"], { following: "1" }), target);
  assert.deepEqual(authOnboardingHref(target), { pathname: "/onboarding", params: { following: "1" } });
  assert.deepEqual(afterAuthReturnHref(target), { pathname: "/", params: { following: "1" } });
  assert.equal(authReturnTarget({ following: ["1", "1"] }), null);
  assert.equal(authReturnTarget({ following: "https://fixture.example.invalid" }), null);
  assert.equal(authReturnTarget({ following: "1", history: "1" }), null);
  assert.deepEqual(authReturnTargetForRoute(["(tabs)", "search"], { following: "1" }), { kind: "search" });
});


test("Profile returns only to the fixed Profile tab through sign-in and reloadable onboarding", () => {
  const target = { kind: "profile" };
  assert.deepEqual(profileSignInHref, { pathname: "/sign-in", params: { profile: "1" } });
  assert.deepEqual(authReturnTargetForRoute(["sign-in"], { profile: "1" }), target);
  assert.deepEqual(authReturnTargetForRoute(["(tabs)", "profile"], {}), target);
  assert.deepEqual(authOnboardingHref(target), { pathname: "/onboarding", params: { profile: "1" } });
  assert.deepEqual(authReturnTargetForRoute(["onboarding"], { profile: "1" }), target);
  assert.equal(afterAuthReturnHref(target), "/profile");
  assert.equal(authReturnTarget({ profile: "1", upload: "1" }), null);
  assert.deepEqual(authReturnTargetForRoute(["search"], { profile: "1" }), { kind: "search" });
  for (const profile of ["//example.invalid", "/profile", ["1"], 1, true]) {
    assert.equal(authReturnTarget({ profile }), null);
  }
});

test("Search carries only its destination across sign-in and setup", () => {
  const target = { kind: "search" };
  assert.deepEqual(searchSignInHref, { pathname: "/sign-in", params: { search: "1" } });
  assert.deepEqual(authReturnTargetForRoute(["sign-in"], { search: "1" }), target);
  assert.deepEqual(authOnboardingHref(target), { pathname: "/onboarding", params: { search: "1" } });
  assert.deepEqual(authReturnTargetForRoute(["onboarding"], { search: "1" }), target);
  assert.equal(afterAuthReturnHref(target), "/search");
  assert.equal(authReturnTarget({ search: ["1"] }), null);
  assert.equal(authReturnTarget({ search: "/elsewhere" }), null);
  assert.equal(authReturnTarget({ search: "1", profile: "1" }), null);
});


test("category and brand continuations carry only one validated destination through onboarding", () => {
  const brand = "Café & Field";
  const starting = collectionSignInHref("brand", brand);
  assert.deepEqual(starting, { pathname: "/sign-in", params: { returnBrand: brand } });
  const target = authReturnTarget(starting.params);
  assert.deepEqual(authOnboardingHref(target), { pathname: "/onboarding", params: { returnBrand: brand } });
  assert.deepEqual(afterAuthReturnHref(authReturnTargetForRoute(["brand", "[brand]"], { brand })),
    { pathname: "/brand/[brand]", params: { brand } });
  const category = authReturnTargetForRoute(["category", "[category]"], { category: "accessories", brand: "one-off filter" });
  assert.deepEqual(authOnboardingHref(category), { pathname: "/onboarding", params: { returnCategory: "accessories" } });
  assert.deepEqual(afterAuthReturnHref(category), { pathname: "/category/[category]", params: { category: "accessories" } });
});

test("collection returns do not accept several targets, external routes or arrays", () => {
  for (const params of [
    { returnBrand: ["First", "Second"] },
    { returnBrand: "Café & Field", search: "1" },
    { returnBrand: "Photo Studio", returnCategory: "accessories" },
    { returnBrand: "/profile" },
    { returnBrand: "" },
    { returnCategory: "not-a-category" },
  ]) assert.equal(authReturnTarget(params), null);
  assert.deepEqual(collectionSignInHref("brand", "/profile"), { pathname: "/sign-in", params: { search: "1" } });
});
