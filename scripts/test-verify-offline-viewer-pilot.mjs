import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyOfflineViewerPilot } from "./verify-offline-viewer-pilot.mjs";

const revision = "a".repeat(40);
const tree = "b".repeat(40);
const suites = ["sharePublicPostImageProbe", "inviteGuestSave", "taggedProductDetailsRespectCover", "browsePhotosWithExactProductTag"];
const sources = ["app/[id].tsx", "app/tagged/[tagId].tsx", "components/SharePublicPost.tsx", "components/TaggedProductDetails.tsx",
  "lib/sharePublicPost.ts", "lib/taggedPhotoCollection.ts"];
const header = (sourceSha) => ({ event: "source", sourceSha });
const at = (seconds) => `2026-12-21T05:00:${String(seconds).padStart(2, "0")}.000Z`;
const attempt = (suite, start, status = "passed") => [
  { suite, event: "started", at: at(start) },
  { suite, event: "finished", at: at(start + 1), durationMs: 1000, status },
];
const ndjson = (rows) => rows.map((row) => JSON.stringify(row)).join("\n");
const normal = () => ({
  revision, tree, browserReceipts: [ndjson([header(revision), ...suites.flatMap((suite, index) => attempt(suite, index * 2))])],
  nativeReceipt: {
    schema: "penchant-offline-native-receipt-v1", scope: "offline native source-map verification only",
    sourceSha: revision, sourceTree: tree, completedAt: at(10), platforms: ["ios", "android"],
    matchedSources: [...sources].reverse(), fixtures: { caption: false, taggedComposer: true, retailBarcode: false },
    physicalDeviceTested: false, hostedServicesTested: false,
  },
});

test("matching isolated browser checks and both offline native bundles never claim a live pass", () => {
  const input = normal();
  const received = verifyOfflineViewerPilot(input);
  assert.deepEqual(received.browserChecks, suites);
  assert.deepEqual(received.nativeSourceMaps.verifiedSources, sources);
  assert.equal(received.scope, "offline viewer pilot only");
  assert.equal(received.physicalDeviceTested, false);
  assert.equal(received.hostedServicesTested, false);
});

test("wrong commit, wrong tree, false fixture, unverified platform, and live claims fail closed", () => {
  for (const override of [{ sourceSha: tree }, { sourceTree: revision }, { schema: "other" }, { completedAt: at(99) },
    { platforms: ["android", "android"] }, { matchedSources: sources.slice(1) },
    { fixtures: { caption: false, taggedComposer: false, retailBarcode: false } },
    { physicalDeviceTested: true }, { hostedServicesTested: true }]) {
    const input = normal();
    assert.throws(() => verifyOfflineViewerPilot({ ...input, nativeReceipt: { ...input.nativeReceipt, ...override } }), /missing or doesn’t match/);
  }
});

test("passing receipts from a different branch or an earlier attempt do not pass the gate", () => {
  const input = normal();
  assert.throws(() => verifyOfflineViewerPilot({ ...input, browserReceipts: [ndjson([header(tree), ...suites.flatMap((suite, index) =>
    attempt(suite, index * 2))])] }), /required revision/);
  for (const next of [attempt(suites[0], 12, "failed"), attempt(suites[0], 12).slice(0, 1)]) {
    assert.throws(() => verifyOfflineViewerPilot({ ...input, browserReceipts: [...input.browserReceipts,
      ndjson([header(revision), ...next])] }), /newest result/);
  }
});
