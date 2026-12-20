import assert from "node:assert/strict";
import { test } from "node:test";
import { boundedEarlierPostLookup } from "../lib/earlierPostLookup.ts";

test("returns an immediate outcome and preserves a read rejection", async () => {
  const result = { data: [], error: null };
  assert.equal(await boundedEarlierPostLookup(async () => result), result);
  const failure = new Error("offline");
  await assert.rejects(boundedEarlierPostLookup(async () => { throw failure; }), failure);
});

test("unblocks retry when the old reply is still pending and ignores its late result", async () => {
  let release;
  const previous = new Promise((resolve) => { release = resolve; });
  const first = boundedEarlierPostLookup(() => previous, 10);
  await assert.rejects(first, /timed out/);
  assert.deepEqual(await boundedEarlierPostLookup(async () => []), []);
  release([{ id: "synthetic-old-post" }]);
  await assert.rejects(first, /timed out/);
});
