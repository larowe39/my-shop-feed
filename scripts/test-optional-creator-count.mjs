import assert from "node:assert/strict";
import { test } from "node:test";
import { optionalCreatorCount } from "../lib/optionalCreatorCount.ts";

test("only an obtained nonnegative integer is a count; zero is valid", async () => {
  const owner = new AbortController();
  for (const [response, expected] of [
    [{ count: 0, error: null }, 0], [{ count: 5, error: null }, 5],
    [{ count: 0, error: new Error("offline") }, null], [{ count: null, error: null }, null],
    [{ count: -1, error: null }, null], [{ count: 0.5, error: null }, null],
    [{ count: Infinity, error: null }, null],
  ]) {
    assert.equal(await optionalCreatorCount(async () => response, owner.signal), expected);
  }
  assert.equal(await optionalCreatorCount(async () => { throw new Error("offline"); }, owner.signal), null);
});

test("deadline aborts only the count and retires late results", async () => {
  const owner = new AbortController();
  let deliver, signal;
  const stalled = optionalCreatorCount((s) => {
    signal = s;
    return new Promise((resolve) => { deliver = resolve; });
  }, owner.signal, 5);
  const neighbor = optionalCreatorCount(async () => ({ count: 0, error: null }), owner.signal);
  assert.equal(await neighbor, 0);
  assert.equal(await stalled, null);
  assert.equal(signal.aborted, true);
  assert.equal(owner.signal.aborted, false);
  deliver({ count: 9, error: null });
  assert.equal(await stalled, null);
});

test("leaving or changing viewers cancels the count, including a queued start", async () => {
  const owner = new AbortController();
  let signal;
  const reading = optionalCreatorCount((s) => {
    signal = s;
    return new Promise(() => {});
  }, owner.signal);
  await Promise.resolve();
  owner.abort();
  assert.equal(await reading, null);
  assert.equal(signal.aborted, true);
  let invoked = false;
  const lateStart = new AbortController();
  const pending = optionalCreatorCount(async () => { invoked = true; return { count: 1, error: null }; }, lateStart.signal);
  lateStart.abort();
  assert.equal(await pending, null);
  assert.equal(await optionalCreatorCount(async () => { invoked = true; return { count: 1, error: null }; }, lateStart.signal), null);
  assert.equal(invoked, false);
});
