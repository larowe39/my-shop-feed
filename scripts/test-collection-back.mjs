import assert from "node:assert/strict";
import { test } from "node:test";
import { collectionBackPlan } from "../lib/collectionBack.ts";

const route = (name, params) => ({ name, params });
const state = (...routes) => ({ index: routes.length - 1, routes });
const hub = route("(tabs)");
const auth = route("sign-in", { returnCategory: "home" });
const setup = route("onboarding", { returnCategory: "home" });
const home = route("category/[category]", { category: "home" });
const other = route("category/[category]", { category: "shoes" });
const brand = route("brand/[brand]", { brand: ["Fixture%20Brand"] });

test("a direct collection goes to a stable hub and a normal Back keeps the previous screen", () => {
  assert.deepEqual(collectionBackPlan(state(home), false, "category", "home"), { action: "fallback" });
  assert.deepEqual(collectionBackPlan(state(home), true, "category", "home"), { action: "dismiss-to-hub" });
  assert.deepEqual(collectionBackPlan(state(hub, home), true, "category", "home"), { action: "back" });
  assert.deepEqual(collectionBackPlan(state(other, home), true, "category", "home"), { action: "back" });
});

test("a resumed collection never goes Back to the same collection or auth forms", () => {
  assert.deepEqual(collectionBackPlan(state(hub, home, auth, setup, home), true, "category", "home"),
    { action: "dismiss", count: 4 });
  assert.deepEqual(collectionBackPlan(state(home, auth, setup, home), true, "category", "home"),
    { action: "dismiss-to-hub" });
  assert.deepEqual(collectionBackPlan(state(hub, brand, auth, setup, brand), true, "brand", "Fixture%20Brand"),
    { action: "dismiss", count: 4 });
});

test("a different explicit brand filter or a literal percent label stays a distinct prior view", () => {
  const filtered = route("category/[category]", { category: "home", brand: "Fixture" });
  assert.deepEqual(collectionBackPlan(state(filtered, home), true, "category", "home"), { action: "back" });
  const different = route("brand/[brand]", { brand: "Fixture Brand" });
  assert.deepEqual(collectionBackPlan(state(different, brand), true, "brand", "Fixture%20Brand"), { action: "back" });
});

test("the same creator profile keeps a real prior photo but skips a duplicate after sign-in", () => {
  const profile = route("seller/[userId]", { userId: "synthetic-seller" });
  const photo = route("[id]", { id: "synthetic-photo" });
  const signIn = route("sign-in", { seller: "synthetic-seller" });
  assert.deepEqual(collectionBackPlan(state(photo, profile), true, "userId", "synthetic-seller"), { action: "back" });
  assert.deepEqual(collectionBackPlan(state(photo, profile, signIn, profile), true, "userId", "synthetic-seller"),
    { action: "dismiss", count: 3 });
});
