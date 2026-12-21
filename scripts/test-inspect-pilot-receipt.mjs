import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyPilotReceipt } from "./inspect-pilot-receipt.mjs";
const sha = "ac".repeat(20);
const cases = ["first", "second"];
const at = (second) => `2026-12-21T18:23:${String(second).padStart(2, "0")}.000Z`;
const start = (suite, when) => ({ event: "started", suite, at: at(when) });
const finish = (suite, when, status = "passed") => ({ event: "finished", suite, at: at(when), durationMs: 1000, status });
const source = { event: "source", sourceSha: sha };
const rows = [source, start("first", 10), finish("first", 11), start("second", 12), finish("second", 13)];
const wire = (data) => data.map((line) => JSON.stringify(line)).join("\n") + "\n";

test("accepts a complete ordered exact-revision receipt", () => {
  assert.equal(verifyPilotReceipt(wire(rows), sha, cases), "passed");
});
test("rejects a truncated or still-running receipt instead of counting early passes", () => {
  assert.equal(verifyPilotReceipt(wire(rows.slice(0, 4)), sha, cases), "wrong_coverage");
  assert.equal(verifyPilotReceipt(wire(rows).slice(0, -1), sha, cases), "incomplete_receipt");
});
test("rejects wrong revision, wrong suite, and double counting", () => {
  assert.equal(verifyPilotReceipt(wire(rows), "db".repeat(20), cases), "wrong_revision");
  assert.equal(verifyPilotReceipt(wire(rows), sha, ["second", "first"]), "wrong_coverage");
  assert.equal(verifyPilotReceipt(wire([...rows.slice(0, 3), ...rows.slice(1, 3)]), sha, cases), "wrong_coverage");
  assert.equal(verifyPilotReceipt(wire(rows), sha, ["first", "first"]), "invalid_expectation");
});
test("rejects failed/interrupted runs and backward completion times", () => {
  assert.equal(verifyPilotReceipt(wire([...rows.slice(0, 4), finish("second", 13, "failed")]), sha, cases), "check_did_not_pass");
  assert.equal(verifyPilotReceipt(wire([...rows.slice(0, 4), finish("second", 13, "interrupted")]), sha, cases), "check_did_not_pass");
  assert.equal(verifyPilotReceipt(wire([...rows.slice(0, 4), finish("second", 11)]), sha, cases), "invalid_time");
});
