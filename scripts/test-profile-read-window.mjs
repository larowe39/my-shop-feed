import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { startProfileReadWindow } from "../lib/profileReadWindow.ts";

test("a profile read times out once and aborts without changing an abandoned request", async () => {
  const waiting = new AbortController();
  let calls = 0;
  const ended = new Promise((resolve) => {
    startProfileReadWindow(waiting, () => { calls++; resolve(); }, 5);
  });
  await ended;
  assert.equal(waiting.signal.aborted, true);
  assert.equal(calls, 1);
  const left = new AbortController();
  const stop = startProfileReadWindow(left, () => { calls++; }, 5);
  stop();
  left.abort();
  await wait(15);
  assert.equal(calls, 1);
});

test("normal completion releases the clock without aborting a finished profile read", async () => {
  const completed = new AbortController();
  const stop = startProfileReadWindow(completed, () => assert.fail("completed read reported a failure"), 5);
  stop();
  await wait(15);
  assert.equal(completed.signal.aborted, false);
});
