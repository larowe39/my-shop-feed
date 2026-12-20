import assert from "node:assert/strict";
import test from "node:test";
import { createDeviceCaptionDraft } from "../lib/deviceCaptionDraft.ts";

const alice = "a1010203-0405-0607-0809-101112131415";
const bob = "b1010203-0405-0607-0809-101112131415";
const disk = () => {
  const rows = new Map();
  return { rows, get: async (key) => rows.get(key) ?? null,
    set: async (key, value) => { rows.set(key, value); },
    remove: async (key) => { rows.delete(key); } };
};

test("a caption-only backup returns after restart only for the same signed-in account", async () => {
  const storage = disk();
  const first = createDeviceCaptionDraft(storage, () => 10);
  assert.equal(await first.read(alice), null);
  assert.equal(await first.save(alice, " A favorite old lamp. "), "A favorite old lamp.");
  const next = createDeviceCaptionDraft(storage, () => 20);
  assert.equal(await next.read(bob), null);
  assert.equal(await next.read(alice.toUpperCase()), "A favorite old lamp.");
  assert.deepEqual(Object.keys(JSON.parse([...storage.rows.values()][0])), ["caption", "savedAt"]);
  assert.throws(() => next.read("guest"), /requires a signed-in account/);
});

test("expiry and malformed or excessive content become unusable", async () => {
  const storage = disk();
  let time = 10;
  const store = createDeviceCaptionDraft(storage, () => time);
  assert.throws(() => store.save(alice, " "), /Enter a caption/);
  assert.throws(() => store.save(alice, "A".repeat(281)), /Enter a caption/);
  await store.save(alice, "Desk lamp");
  const slot = [...storage.rows.keys()][0];
  time += 86_400_000;
  assert.equal(await store.read(alice), null);
  assert.equal(storage.rows.size, 0);
  await storage.set(slot, "unreadable caption contents");
  assert.equal(await store.read(alice), null);
  assert.equal(storage.rows.size, 0);
});

test("confirmed publish clears a matching caption but never another draft or another account", async () => {
  const store = createDeviceCaptionDraft(disk(), () => 10);
  await store.save(alice, "Older");
  await store.save(bob, "Older");
  await store.clearIfPublished(alice, "Different");
  assert.equal(await store.read(alice), "Older");
  await store.clearIfPublished(alice, "Older ");
  assert.equal(await store.read(alice), null);
  assert.equal(await store.read(bob), "Older");
});

test("a delayed save cannot resurrect a backup after an explicit discard", async () => {
  const storage = disk();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const store = createDeviceCaptionDraft({ ...storage, set: async (...args) => {
    await gate;
    await storage.set(...args);
  } }, () => 10);
  const save = store.save(alice, "A caption");
  const discard = store.remove(alice);
  release();
  await Promise.all([save, discard]);
  assert.equal(await store.read(alice), null);
});
