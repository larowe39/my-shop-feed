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

test("a failed local read never overwrites unread searches, and a retry can proceed", async () => {
  let denyRead = false;
  const data = new Map();
  let writes = 0;
  const store = createRecentSearchStore({
    getItem: async (key) => {
      if (denyRead) throw Error("synthetic storage failure with private detail");
      return data.get(key) ?? null;
    },
    setItem: async (key, value) => { writes++; data.set(key, value); },
    removeItem: async (key) => { data.delete(key); },
  });
  await store.save("buyer-a", "saved term");
  denyRead = true;
  await assert.rejects(store.save("buyer-a", "new term"), { message: "Recent searches storage is unavailable." });
  await assert.rejects(store.remove("buyer-a", "saved term"), { message: "Recent searches storage is unavailable." });
  assert.equal(writes, 1);
  denyRead = false;
  assert.deepEqual(await store.load("buyer-a"), ["saved term"]);
  assert.deepEqual(await store.save("buyer-a", "new term"), ["new term", "saved term"]);
});

test("failed local removal is not reported as cleared and later deletion can retry", async () => {
  let denyWrite = false;
  let denyRead = false;
  const data = new Map();
  const store = createRecentSearchStore({
    getItem: async (key) => {
      if (denyRead) throw Error("local read unavailable");
      return data.get(key) ?? null;
    },
    setItem: async (key, value) => {
      if (denyWrite && key.endsWith("buyer-a")) throw Error("local write unavailable");
      data.set(key, value);
    },
    removeItem: async (key) => {
      if (denyWrite && key.endsWith("buyer-a")) throw Error("local removal unavailable");
      data.delete(key);
    },
  });
  await store.save("buyer-a", "trail");
  await store.save("buyer-a", "lamp");
  await store.save("buyer-b", "shelf");
  denyWrite = true;
  await Promise.all([
    assert.rejects(store.remove("buyer-a", "lamp"), /storage is unavailable/),
    assert.rejects(store.clear("buyer-a"), /storage is unavailable/),
    store.save("buyer-b", "bench"),
  ]);
  assert.deepEqual(await store.load("buyer-a"), ["lamp", "trail"]);
  assert.deepEqual(await store.load("buyer-b"), ["bench", "shelf"]);
  denyWrite = false;
  denyRead = true;
  assert.deepEqual(await store.clear("buyer-a"), []);
  denyRead = false;
  assert.deepEqual(await store.load("buyer-a"), []);
  assert.deepEqual(await store.load("buyer-b"), ["bench", "shelf"]);
});
