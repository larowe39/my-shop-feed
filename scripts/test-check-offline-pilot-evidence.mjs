import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkOfflinePilotEvidence, parseOfflinePilotArgs } from "./check-offline-pilot-evidence.mjs";

const sourceSha = "a".repeat(40), sourceTree = "b".repeat(40);
const identity = { sourceSha, sourceTree };
const requiredSuites = ["photos", "recovery"];
const at = (second) => `2026-12-21T18:20:${String(second).padStart(2, "0")}.000Z`;
const start = (suite, time) => ({ event: "started", suite, at: at(time) });
const finish = (suite, time, status = "passed") => ({ event: "finished", suite, at: at(time), status, durationMs: 1000 });
const rows = (...items) => [{ event: "source", sourceSha }, ...items].map((row) => JSON.stringify(row)).join("\n");
const success = rows(start("photos", 1), finish("photos", 2), start("recovery", 4), finish("recovery", 5));
const nativeReceipt = {
  schema: "penchant-offline-native-receipt-v1", scope: "offline native source-map verification only",
  sourceSha, sourceTree, completedAt: at(6), platforms: ["ios", "android"],
  matchedSources: ["app/(tabs)/upload.tsx", "components/TaggedUploadFields.tsx"],
  fixtures: { caption: true, taggedComposer: true, retailBarcode: false },
  physicalDeviceTested: false, hostedServicesTested: false,
};
const options = { identity, requiredSuites, nativeReceipt, browserReceipts: [success] };

test("matching local receipts show offline readiness without claiming a device or hosted publish", () => {
  const report = checkOfflinePilotEvidence(options);
  assert.equal(report.offlineChecksPassed, true);
  assert.equal(report.sourceTree, sourceTree);
  assert.deepEqual(report.nativeSourceMaps, ["ios", "android"]);
  assert.match(report.physicalIphonePublish, /not verified/);
  assert.match(report.hostedStagingPublish, /not verified/);
});

test("a later attempt without a receipt, or a missing browser suite, stops the gate", () => {
  const incomplete = checkOfflinePilotEvidence({ ...options, browserReceipts: [success, rows(start("recovery", 7))] });
  assert.equal(incomplete.offlineChecksPassed, false);
  assert.deepEqual(incomplete.browser, [{ suite: "photos", status: "passed" }, { suite: "recovery", status: "unfinished" }]);
  assert.equal(checkOfflinePilotEvidence({ ...options, browserReceipts: [rows(start("photos", 1), finish("photos", 2))] })
    .browser[1].status, "missing");
});

test("reject receipts from a different source and native receipts with missing bundle proof", () => {
  for (const changed of [
    { sourceSha: sourceTree }, { sourceTree: sourceSha }, { platforms: ["ios", "ios"] },
    { matchedSources: ["app/(tabs)/upload.tsx"] }, { physicalDeviceTested: true }, { hostedServicesTested: true },
    { completedAt: "2026-02-31T12:00:00.000Z" }, { rawLog: "private synthetic fixture" },
  ]) {
    assert.throws(() => checkOfflinePilotEvidence({ ...options, nativeReceipt: { ...nativeReceipt, ...changed } }));
  }
  assert.throws(() => checkOfflinePilotEvidence({ ...options, browserReceipts: [success, success.replace(sourceSha, sourceTree)] }));
});

test("the CLI binds explicit files but suppresses input paths and emits no partial report on error", () => {
  const args = ["--revision", sourceSha, "--browser-group", "photoFirstPilotCombinedRehearsal",
    "--native", "PRIVATE_FIXTURE.json", "--browser", "PRIVATE_FIXTURE.ndjson"];
  assert.deepEqual(parseOfflinePilotArgs(args), {
    revision: sourceSha, group: "photoFirstPilotCombinedRehearsal",
    native: "PRIVATE_FIXTURE.json", browser: ["PRIVATE_FIXTURE.ndjson"],
  });
  assert.throws(() => parseOfflinePilotArgs([...args, "--browser", "PRIVATE_FIXTURE.ndjson"]));
  const script = fileURLToPath(new URL("./check-offline-pilot-evidence.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.doesNotMatch(result.stderr, /PRIVATE_FIXTURE|aaaaaaaa/);
});
