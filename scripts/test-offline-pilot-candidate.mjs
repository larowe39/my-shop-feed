import test from "node:test";
import assert from "node:assert/strict";
import { checkOfflinePilotCandidate, parseOfflineCandidateArgs } from "./check-offline-pilot-candidate.mjs";

const identity = { sourceSha: "a".repeat(40), sourceTree: "b".repeat(40) };
const suite = "signedInFeedPinnedWordmarkReturnToTop";
const at = "2026-12-21T10:32:00.000Z";
const end = "2026-12-21T10:32:00.040Z";
const source = "app/(tabs)/index.tsx";
const browser = (...status) => [
  { event: "source", sourceSha: identity.sourceSha }, { event: "started", suite, at },
  ...status.map((s) => ({ event: "finished", suite, at: end, durationMs: 40, status: s })),
].map((row) => JSON.stringify(row)).join("\n");
const receipt = () => ({
  schema: "penchant-offline-native-receipt-v1",
  scope: "offline native source-map verification only", ...identity, completedAt: end,
  platforms: ["ios","android"], matchedSources: [source],
  fixtures: { caption:false, taggedComposer:true, retailBarcode:false },
  physicalDeviceTested: false, hostedServicesTested: false,
});
const checked = (nativeReceipt, browserReceipts = [browser("passed")], requiredSources = [source]) =>
  checkOfflinePilotCandidate({ identity, nativeReceipt, browserReceipts, requiredSources, requiredSuites:[suite] });

test("same-source browser and paired native proof qualifies only for offline review", () => {
  const report = checked({ ...receipt(), account:"ignored synthetic data" });
  assert.equal(report.eligibleForOfflineReview,true);
  assert.equal(report.physicalDeviceTested,false);
  assert.equal(report.hostedServicesTested,false);
  assert.deepEqual(report.nativePlatforms,["ios","android"]);
  assert.equal(JSON.stringify(report).includes("ignored"),false);
});

test("incomplete suites and missing native sources are not eligible", () => {
  assert.equal(checked(receipt(),[browser()]).eligibleForOfflineReview,false);
  assert.equal(checked(receipt(),[browser("failed")]).eligibleForOfflineReview,false);
  const other = "app/(tabs)/search.tsx";
  const report = checked(receipt(),[browser("passed")],[source,other]);
  assert.deepEqual(report.missingNativeSources,[other]);
  assert.equal(report.eligibleForOfflineReview,false);
});

test("rejects mismatched revision or tree, missing platform, wrong clock and device claims", () => {
  for (const variant of [
    {sourceSha:"c".repeat(40)}, {sourceTree:"d".repeat(40)}, {platforms:["ios"]},
    {platforms:["ios","android","unknown"]}, {platforms:["ios,android"]}, {completedAt:"2026-02-30T10:32:00.000Z"},
    {physicalDeviceTested:true}, {hostedServicesTested:true}, {matchedSources:["../private.txt"]},
    {fixtures:{caption:false, taggedComposer:true, retailBarcode:"unknown"}},
  ]) assert.throws(() => checked({...receipt(),...variant}),/Invalid or mismatched native receipt/);
  assert.throws(() => checked(receipt(),[browser("passed").replace(identity.sourceSha,"e".repeat(40))]),/required revision/);
});

test("the CLI requires an exact revision, both local receipts and named suites and sources", () => {
  const valid = ["--revision",identity.sourceSha,"--native-receipt","/tmp/native.json",
    "--browser-receipt","/tmp/browser.ndjson","--native-source",source,"--require-suite",suite];
  assert.equal(parseOfflineCandidateArgs(valid).revision,identity.sourceSha);
  assert.throws(() => parseOfflineCandidateArgs(valid.slice(0,-2)));
  assert.throws(() => parseOfflineCandidateArgs([...valid,"--native-source",source]));
  assert.throws(() => parseOfflineCandidateArgs([...valid,"--browser-receipt","https://example.invalid/proof"]));
});

test("if explicitly required, a default export cannot satisfy the photo gesture fixture", () => {
  const args = { identity, requiredSuites:[suite], requiredSources:[source], browserReceipts:[browser("passed")],
    requirePhotoGestures:true };
  const old = checkOfflinePilotCandidate({ ...args, nativeReceipt:receipt() });
  assert.equal(old.missingNativePhotoGestureFixture,true);
  assert.equal(old.eligibleForOfflineReview,false);
  const native = receipt();
  native.fixtures.photoGestures = true;
  assert.equal(checkOfflinePilotCandidate({ ...args, nativeReceipt:native }).eligibleForOfflineReview,true);
  native.fixtures.taggedComposer = false;
  assert.throws(() => checkOfflinePilotCandidate({ ...args, nativeReceipt:native }),/Invalid or mismatched native receipt/);
});
