import assert from "node:assert/strict";
import test from "node:test";
import { createDevicePublishReview, PUBLISH_REVIEW_TTL_MS } from "../lib/devicePublishReview.ts";

const owner = "00000000-0000-4000-8000-000000000003";
const other = "00000000-0000-4000-8000-000000000004";
const fixture = () => {
  const data = new Map();
  const storage = {
    get: async (key) => data.get(key) ?? null,
    set: async (key, value) => { data.set(key, value); },
    remove: async (key) => { data.delete(key); },
  };
  return { data, storage };
};

test("a reloaded store reads only the signed-in owner's unresolved marker", async () => {
  const { data, storage } = fixture();
  const now = () => 1_000_000;
  await createDevicePublishReview(storage, now).mark(owner);
  const reloaded = createDevicePublishReview(storage, now);
  assert.equal(await reloaded.check(owner), true);
  assert.equal(await reloaded.check(other), false);
  assert.deepEqual([...data], [["penchant.publish-review.v1." + owner, String(now())]]);
  assert.throws(() => reloaded.check("../other"), /signed-in account/);
  assert.throws(() => reloaded.mark(""), /signed-in account/);
  assert.throws(() => reloaded.clear("local"), /signed-in account/);
});

test("expired, future and malformed entries cannot lock the composer", async () => {
  const { data, storage } = fixture();
  let now = 5_000_000;
  const review = createDevicePublishReview(storage, () => now);
  await review.mark(owner);
  now += PUBLISH_REVIEW_TTL_MS - 1;
  assert.equal(await review.check(owner), true);
  now++;
  assert.equal(await review.check(owner), false);
  const key = "penchant.publish-review.v1." + other;
  data.set(key, String(now + 10));
  assert.equal(await review.check(other), false);
  data.set(key, JSON.stringify({ text: "not a marker" }));
  assert.equal(await review.check(other), false);
  assert.equal(data.size, 0);
});

test("an explicit clear follows the pending mark without touching another owner", async () => {
  const { data, storage } = fixture();
  let unblock;
  const held = new Promise(resolve => { unblock = resolve; });
  const review = createDevicePublishReview({
    ...storage, set: async (key, value) => {
      if (key.endsWith(owner)) await held;
      await storage.set(key, value);
    },
  }, () => 500);
  const mark = review.mark(owner);
  const clear = review.clear(owner);
  await review.mark(other);
  const oldCheck = review.check(owner);
  assert.deepEqual([...data.keys()], ["penchant.publish-review.v1." + other]);
  unblock();
  await Promise.all([mark, clear]);
  assert.equal(await oldCheck, false);
  assert.equal(await review.check(other), true);
});

test("one storage failure does not poison the next action", async () => {
  const { storage } = fixture();
  let refusal = true;
  const review = createDevicePublishReview({
    ...storage, get: async (key) => {
      if (refusal) { refusal = false; throw Error("synthetic unavailable local store"); }
      return storage.get(key);
    },
  }, () => 100);
  await review.mark(owner);
  await assert.rejects(review.check(owner), /unavailable local store/);
  assert.equal(await review.check(owner), true);
});

test("an older receipt cannot clear a newer attempt marker for the same account", async () => {
  const { data, storage } = fixture();
  const review = createDevicePublishReview(storage, () => 1500);
  const first = review.begin(owner);
  const second = review.begin(owner);
  await Promise.all([first.saved, second.saved]);
  assert.notEqual(first.attempt, second.attempt);
  assert.deepEqual([...data.values()], ["1500:2"]);
  await review.clearAttempt(owner, first.attempt);
  assert.equal(await review.check(owner), true);
  await review.clearAttempt(owner, second.attempt);
  assert.equal(await review.check(owner), false);
});

test("a bounded caller can queue a cancellation while a marker write is still pending", async () => {
  const { storage } = fixture();
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const review = createDevicePublishReview({
    ...storage, set: async (key, value) => { await held; await storage.set(key, value); },
  }, () => 1500);
  const pending = review.begin(owner);
  const cancel = review.clearAttempt(owner, pending.attempt);
  release();
  await Promise.all([pending.saved, cancel]);
  assert.equal(await review.check(owner), false);
});
