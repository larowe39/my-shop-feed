import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmListingEditWrite as confirm } from "../lib/listingEditWrite.ts";

const correct = { id: "fixture-post", user_id: "fixture-owner", caption: "New caption" };

test("only the requested listing and owner row confirm a saved edit", async () => {
  const run = (data) => confirm(() => Promise.resolve({ data, status: 200, error: null }), correct.id, correct.user_id);
  assert.deepEqual(await run(correct), { outcome: "saved", row: correct });
  assert.deepEqual(await run(null), { outcome: "changed" });
  assert.deepEqual(await run({ ...correct, user_id: "other-owner" }), { outcome: "unconfirmed" });
});

test("a timeout or gateway failure requires a read, never a duplicate write", async () => {
  let attempts = 0;
  let usedSignal;
  assert.deepEqual(await confirm((signal) => {
    attempts++;
    usedSignal = signal;
    return new Promise(() => {});
  }, correct.id, correct.user_id, 20), { outcome: "unconfirmed" });
  assert.equal(attempts, 1);
  assert.equal(usedSignal.aborted, true);
  for (const status of [0, 408, 503]) {
    assert.deepEqual(await confirm(() => Promise.resolve({ data: null, error: { message: "No confirmation" }, status }),
      correct.id, correct.user_id), { outcome: "unconfirmed" });
  }
  await assert.rejects(confirm(() => Promise.resolve({ data: null, error: new Error("Definite rejection"), status: 403 }),
    correct.id, correct.user_id), /Definite rejection/);
});
