import assert from "node:assert/strict";
import { test } from "node:test";
import { createRecentSearchStore } from "../lib/recentSearchStore.ts";

const fixture = () => {
  const data = new Map([["penchant.recent-searches", JSON.stringify(["legacy shared term"])]]);
  const store = createRecentSearchStore({
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => { data.set(key, value); },
    removeItem: async (key) => { data.delete(key); },
  });
  return { data, store };
};

test("history is kept per authenticated account and never reads the old shared key", async () => {
  const { store } = fixture();
  assert.deepEqual(await store.load("buyer-a"), []);
  await store.save("buyer-a", " Trail  bag ");
  await store.save(undefined, "Guest search");
  assert.deepEqual(await store.load("buyer-a"), ["Trail bag"]);
  assert.deepEqual(await store.load("buyer-b"), []);
  assert.deepEqual(await store.load(undefined), []);
});

test("rapid submissions deduplicate and clearing one account does not affect another", async () => {
  const { data, store } = fixture();
  await Promise.all([
    store.save("buyer-a", "Trail"), store.save("buyer-a", "Shirt"), store.save("buyer-a", "trail"),
    store.save("buyer-b", "Lamp"),
  ]);
  assert.deepEqual(await store.load("buyer-a"), ["trail", "Shirt"]);
  await store.remove("buyer-a", "Shirt");
  assert.deepEqual(await store.load("buyer-a"), ["trail"]);
  await store.clear("buyer-a");
  assert.deepEqual(await store.load("buyer-a"), []);
  assert.deepEqual(await store.load("buyer-b"), ["Lamp"]);
  assert.equal(data.has("penchant.search-history.v2.buyer-a"), false);
});

test("equivalent search spellings keep the last submitted readable term", async () => {
  const { store } = fixture();
  await store.save("buyer-a", "cafe decor");
  await store.save("buyer-a", "  Café   Décor! ");
  await store.save("buyer-a", "...");
  assert.deepEqual(await store.load("buyer-a"), ["Café Décor!"]);
  await store.remove("buyer-a", "Café Décor!");
  assert.deepEqual(await store.load("buyer-a"), []);
});
