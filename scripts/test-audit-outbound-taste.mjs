import assert from "node:assert/strict";
import { test } from "node:test";
import { compareOutboundTasteFixtures } from "./audit-outbound-taste.mjs";

test("the offline experiment is deterministic and labels attempts, not visits", () => {
  const first = compareOutboundTasteFixtures();
  assert.deepEqual(first, compareOutboundTasteFixtures());
  assert.match(first.source, /fabricated fixture only; attempts are not visits/);
  assert.deepEqual(first.currentReplay.map((row) => row.outboundAttempts), [0, 1, 2]);
  assert.equal(first.currentReplay[2].order[0], "Linked showroom stool");
  assert.equal(first.comparisonReplay.order[0], "Built workbench");
});

test("omitting outbound attempts preserves explicit photo activity and its reversals", () => {
  const [save, genuine, undone, attempts] = compareOutboundTasteFixtures().photoFirstJourneys;
  assert.deepEqual([save, genuine, undone, attempts].map((row) => row.outboundAttempts), [2, 2, 2, 2]);
  assert.deepEqual([save.discoveryOnly.savedPostTaste, save.discoveryOnly.linkedPostTaste], [5, 0]);
  assert.deepEqual([genuine.discoveryOnly.savedPostTaste, genuine.discoveryOnly.linkedPostTaste], [5, 6]);
  assert.deepEqual([undone.discoveryOnly.savedPostTaste, undone.discoveryOnly.linkedPostTaste], [0, 3]);
  assert.deepEqual([attempts.discoveryOnly.savedPostTaste, attempts.discoveryOnly.linkedPostTaste], [0, 0]);
  assert.deepEqual([save, genuine, undone, attempts].map((row) =>
    row.current.linkedPostTaste - row.discoveryOnly.linkedPostTaste), [12, 12, 12, 12]);
});
