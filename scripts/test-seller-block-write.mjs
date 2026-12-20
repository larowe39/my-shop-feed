import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmSellerBlockWrite as confirm } from "../lib/sellerBlockWrite.ts";

test("only a confirmed mutation or idempotent existing block is success", async () => {
  const outcome = (code) => () => Promise.resolve({ error: code ? { code } : null });
  assert.equal(await confirm(true, outcome()), "updated");
  assert.equal(await confirm(true, outcome("23505")), "updated");
  assert.equal(await confirm(false, outcome("23505")), "unconfirmed");
  assert.equal(await confirm(false, outcome("42501")), "error");
  assert.equal(await confirm(false, outcome("synthetic_gateway_failure")), "unconfirmed");
});

test("a timed-out block is not replayed or treated as rejected", async () => {
  let calls = 0;
  let attempted;
  const result = await confirm(true, (signal) => {
    calls++;
    attempted = signal;
    return new Promise(() => {});
  }, 20);
  assert.equal(result, "unconfirmed");
  assert.equal(calls, 1);
  assert.equal(attempted.aborted, true);
});
