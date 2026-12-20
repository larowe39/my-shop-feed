import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { selectChecks } from "./pilot-regressions.mjs";
import { summarizePhotoPilotEvidence as summarize } from "./summarize-photo-pilot-evidence.mjs";

const revision = "a".repeat(40);
const names = selectChecks(["--group", "photoLedPilotRehearsal"]).names;
const data = [{ event: "source", sourceSha: revision }, ...names.flatMap((suite, index) => [
  { suite, event: "started", at: new Date(Date.UTC(2026, 11, 20, 20, index, 0)).toISOString() },
  { suite, event: "finished", at: new Date(Date.UTC(2026, 11, 20, 20, index, 1)).toISOString(), durationMs: 1000, status: "passed" },
])];
const lines = (events) => events.map((e) => JSON.stringify(e)).join("\n");

test("an exact full offline run is separate from a physical or hosted test", () => {
  const report = summarize(lines(data), revision);
  assert.equal(report.complete, true);
  assert.equal(report.physicalDeviceVerified, false);
  assert.equal(report.hostedStagingVerified, false);
  assert.deepEqual(report.cases.map((item) => item.suite), names);
  assert.ok(report.cases.every((item) => item.state === "passed"));
});

test("a pending event, skipped step or failure never becomes a pass", () => {
  const pending = summarize(lines(data.slice(0, 4)), revision);
  assert.equal(pending.complete, false);
  assert.deepEqual(pending.cases.slice(0, 3).map((item) => item.state), ["passed", "unfinished", "not-run"]);
  const failed = summarize(lines(data.map((row, i) => i === 2 ? { ...row, status: "failed" } : row)), revision);
  assert.equal(failed.complete, false);
  assert.equal(failed.cases[0].state, "failed");
  const interrupted = data.map((row, i) => i === 2 ? { ...row, status: "interrupted" } : row);
  assert.throws(() => summarize(lines(interrupted), revision), /after an interruption/);
});

test("source drift, reordered results and private lines are rejected without echoing input", () => {
  assert.throws(() => summarize(lines(data), "b".repeat(40)), /revision does not match/);
  assert.throws(() => summarize(lines([data[0], data[3]]), revision), /expected order/);
  assert.throws(() => summarize(lines([data[0], data[1], { ...data[2], at: data[1].at, status: "private example" }]), revision),
    /finish event is invalid/);
  const script = new URL("./summarize-photo-pilot-evidence.mjs", import.meta.url).pathname;
  const invalid = spawnSync(process.execPath, [script, "--revision", revision], { input: "private raw log", encoding: "utf8" });
  assert.equal(invalid.status, 1);
  assert.doesNotMatch(invalid.stderr, /private raw log/);
  const incomplete = spawnSync(process.execPath, [script, "--revision", revision], { input: lines(data.slice(0, 2)), encoding: "utf8" });
  assert.equal(incomplete.status, 1);
  assert.equal(JSON.parse(incomplete.stdout).complete, false);
});
