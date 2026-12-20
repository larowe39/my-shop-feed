import assert from "node:assert/strict";
import { test } from "node:test";
import { createRecentlyViewedStore, recentlyViewedStorageChange } from "../lib/recentlyViewedStore.ts";

function fixture() {
  const data = new Map();
  const store = createRecentlyViewedStore({
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => { data.set(key, value); },
    removeItem: async (key) => { data.delete(key); },
  });
  return { data, store };
}

test("history is opt-in and a different account does not see it", async () => {
  const { data, store } = fixture();
  await store.record("buyer-a", "listing-1");
  assert.equal(data.size, 0);
  await store.setEnabled("buyer-a", true);
  await store.record("buyer-a", "listing-2");
  assert.deepEqual(await store.read("buyer-a"), { enabled: true, ids: ["listing-2"] });
  assert.deepEqual(await store.read("buyer-b"), { enabled: false, ids: [] });
});

test("rapid views deduplicate, order by most recent, and keep only twelve IDs", async () => {
  const { store } = fixture();
  await store.setEnabled("buyer-a", true);
  await Promise.all(Array.from({ length: 15 }, (_, i) => store.record("buyer-a", "listing-" + i)));
  await store.record("buyer-a", "listing-9");
  const { ids } = await store.read("buyer-a");
  assert.equal(ids.length, 12);
  assert.deepEqual(ids.slice(0, 4), ["listing-9", "listing-14", "listing-13", "listing-12"]);
  assert.equal(new Set(ids).size, 12);
});

test("clear preserves opt-in and disabling clears and stops future records", async () => {
  const { store } = fixture();
  await store.setEnabled("buyer-a", true);
  await Promise.all([store.record("buyer-a", "listing-1"), store.clear("buyer-a")]);
  assert.deepEqual(await store.read("buyer-a"), { enabled: true, ids: [] });
  await Promise.all([
    store.record("buyer-a", "listing-2"), store.setEnabled("buyer-a", false), store.record("buyer-a", "listing-3"),
  ]);
  assert.deepEqual(await store.read("buyer-a"), { enabled: false, ids: [] });
  await store.setEnabled("buyer-a", true);
  assert.deepEqual(await store.read("buyer-a"), { enabled: true, ids: [] });
});

test("malformed local data is not rendered and a subsequent opt-in repairs it", async () => {
  const { data, store } = fixture();
  data.set("penchant.recently-viewed.v1.buyer-a", "{broken");
  assert.deepEqual(await store.read("buyer-a"), { enabled: false, ids: [] });
  await store.setEnabled("buyer-a", true);
  await store.record("buyer-a", "/unsafe?query");
  assert.deepEqual(await store.read("buyer-a"), { enabled: true, ids: [] });
});

test("account deletion removes its local key without touching a different account", async () => {
  const { data, store } = fixture();
  await store.setEnabled("buyer-a", true);
  await store.setEnabled("buyer-b", true);
  await Promise.all([
    store.record("buyer-a", "one"), store.removeForDeletedAccount("buyer-a"), store.record("buyer-a", "two"),
  ]);
  assert.equal(data.has("penchant.recently-viewed.v1.buyer-a"), false);
  assert.deepEqual(await store.read("buyer-b"), { enabled: true, ids: [] });
});

test("a pending write in another tab cannot restore disabled or cleared history", async () => {
  for (const action of ["disable", "clear"]) {
    const data = new Map();
    let release;
    let ready;
    const writing = new Promise((resolve) => { ready = resolve; });
    const wait = new Promise((resolve) => { release = resolve; });
    const adapter = {
      getItem: async (key) => data.get(key) ?? null,
      setItem: async (key, value) => { data.set(key, value); },
      removeItem: async (key) => { data.delete(key); },
    };
    const first = createRecentlyViewedStore(adapter);
    const second = createRecentlyViewedStore({
      ...adapter,
      setItem: async (key, value) => {
        ready();
        await wait;
        await adapter.setItem(key, value);
      },
    });
    await first.setEnabled("buyer-a", true);
    const staleWrite = second.record("buyer-a", "old-listing");
    await writing;
    if (action === "disable") await first.setEnabled("buyer-a", false);
    else await first.clear("buyer-a");
    release();
    await staleWrite;
    assert.deepEqual(await first.read("buyer-a"), { enabled: action === "clear", ids: [] });
    if (action === "disable") {
      await first.setEnabled("buyer-a", true);
      assert.deepEqual(await first.read("buyer-a"), { enabled: true, ids: [] });
    }
  }
});

test("clearing in one tab does not re-enable history disabled in another tab", async () => {
  const data = new Map();
  let release;
  let ready;
  const writing = new Promise((resolve) => { ready = resolve; });
  const wait = new Promise((resolve) => { release = resolve; });
  const adapter = {
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => { data.set(key, value); },
    removeItem: async (key) => { data.delete(key); },
  };
  const first = createRecentlyViewedStore(adapter);
  const second = createRecentlyViewedStore({
    ...adapter,
    setItem: async (key, value) => {
      ready();
      await wait;
      await adapter.setItem(key, value);
    },
  });
  await first.setEnabled("buyer-a", true);
  const clearing = second.clear("buyer-a");
  await writing;
  await first.setEnabled("buyer-a", false);
  release();
  await clearing;
  assert.deepEqual(await first.read("buyer-a"), { enabled: false, ids: [] });
});

test("browser storage updates are limited to the signed-in viewer’s exact history keys", () => {
  const key = "penchant.recently-viewed.v1.buyer-a";
  assert.equal(recentlyViewedStorageChange("buyer-a", key), "entries");
  assert.equal(recentlyViewedStorageChange("buyer-a", key + ".permission"), "reset");
  assert.equal(recentlyViewedStorageChange("buyer-a", key + ".reset"), "reset");
  assert.equal(recentlyViewedStorageChange("buyer-a", null), "reset");
  assert.equal(recentlyViewedStorageChange("buyer-b", key), null);
  assert.equal(recentlyViewedStorageChange("buyer-a", key + "b.permission"), null);
  assert.equal(recentlyViewedStorageChange("buyer-a", key + ".other"), null);
  assert.equal(recentlyViewedStorageChange("unknown/invalid", null), null);
});
