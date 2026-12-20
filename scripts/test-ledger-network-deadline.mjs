import assert from "node:assert/strict";
import { test } from "node:test";
import { ledgerSendWithinDeadline } from "../lib/feedbackLedger.ts";

test("a held feedback operation releases a deadline without claiming its outcome", async () => {
  let wasAborted;
  let finish;
  const held = ledgerSendWithinDeadline((signal) => {
    signal.addEventListener("abort", () => { wasAborted = signal.aborted; });
    return new Promise((resolve) => { finish = resolve; });
  }, 5);
  await assert.rejects(held, /Ledger send deadline/);
  assert.equal(wasAborted, true);
  finish(true);
  assert.deepEqual(await ledgerSendWithinDeadline(async (signal) => {
    assert.equal(signal.aborted, false);
    return { data: true };
  }, 50), { data: true });
});

test("feedback rejection is not recast as a success or busy receipt", async () => {
  const failed = new Error("Synthetic feedback failure");
  await assert.rejects(ledgerSendWithinDeadline(async () => { throw failed; }, 100), (error) => error === failed);
});
