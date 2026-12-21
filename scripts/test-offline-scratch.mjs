import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { inspectOfflineScratch, requireOfflineScratch } from "./fixtures/offline-scratch.mjs";
import { runPilotChecks } from "./pilot-regressions.mjs";

const GiB = 1024n * 1024n * 1024n;
const quota = (overrides = {}) => ({ bsize: 4096n, bavail: GiB / 4096n, files: 200_000n, ffree: 40_000n, ...overrides });
const fixture = (overrides) => {
  const base = "/private/test/scratch";
  return { base, inspect(path, options) {
    assert.equal(path, base);
    assert.deepEqual(options, { bigint: true });
    return quota(overrides);
  } };
};

test("offline scratch distinguishes bytes from available file slots", () => {
  assert.deepEqual(inspectOfflineScratch("native", fixture()), { outcome: "ready", problems: [] });
  assert.deepEqual(inspectOfflineScratch("browser", fixture({ bavail: 0n })), {
    outcome: "insufficient", problems: ["not enough free space"],
  });
  assert.deepEqual(inspectOfflineScratch("native", fixture({ ffree: 0n })), {
    outcome: "insufficient", problems: ["not enough free file slots"],
  });
  assert.throws(() => requireOfflineScratch("native", fixture({ bavail: 4096n, ffree: 5n })), (error) => {
    assert.match(error.message, /not started: not enough free space and not enough free file slots/);
    assert.doesNotMatch(error.message, /private\/test|passed|app failure/);
    return true;
  });
});

test("unknown capacity metadata is not reported as a full disk", () => {
  assert.deepEqual(inspectOfflineScratch("browser", fixture({ files: 0n, ffree: 0n })),
    { outcome: "ready", problems: [] });
  assert.deepEqual(requireOfflineScratch("native", { inspect: () => { throw Error("unavailable"); } }),
    { outcome: "unknown", problems: [] });
  assert.equal(inspectOfflineScratch("native", fixture({ ffree: 8_000n })).outcome, "ready");
  assert.equal(inspectOfflineScratch("native", fixture({ ffree: 7_999n })).outcome, "insufficient");
});

test("a browser plan never checks scratch and a refused launch never creates a receipt", (context) => {
  const root = mkdtempSync(join(tmpdir(), "penchant-scratch-fixture-"));
  context.after(() => rmSync(root, { force: true, recursive: true }));
  const receipt = join(root, "unstarted.ndjson");
  const logs = [];
  const reporter = { log: (text) => logs.push(text), error: (text) => logs.push(text) };
  const rev = "1".repeat(40);
  const neverRun = () => assert.fail("a refused check must not launch a fixture");
  const args = ["--suite", "core", "--evidence-for", rev, "--evidence", receipt];
  assert.equal(runPilotChecks([...args, "--plan"], neverRun, reporter, () => rev,
    () => assert.fail("a plan must not inspect storage")), 0);
  assert.equal(runPilotChecks(args, neverRun, reporter, () => rev,
    (kind) => requireOfflineScratch(kind, fixture({ ffree: 2n }))), 2);
  assert.match(logs.at(-1), /not started: not enough free file slots/);
  assert.equal(existsSync(receipt), false);
});

test("capacity loss between suites does not discard earlier evidence or start the next suite", (context) => {
  const root = mkdtempSync(join(tmpdir(), "penchant-scratch-between-"));
  context.after(() => rmSync(root, { force: true, recursive: true }));
  const receipt = join(root, "partial.ndjson");
  const rev = "2".repeat(40);
  let preflights = 0;
  let cases = 0;
  const result = runPilotChecks([
    "--suite", "core", "--suite", "setupRetry", "--keep-going", "--evidence-for", rev, "--evidence", receipt,
  ], () => { cases++; return { status: 0 }; }, { log() {}, error() {} }, () => rev,
  (kind) => requireOfflineScratch(kind, fixture({ ffree: ++preflights === 1 ? 90_000n : 1n })));
  assert.equal(result, 2);
  assert.equal(cases, 1);
  const rows = readFileSync(receipt, "utf8").trim().split("\n").map(JSON.parse);
  assert.deepEqual(rows.map(({ event, suite, status }) => [event, suite, status]), [
    ["source", undefined, undefined], ["started", "core", undefined], ["finished", "core", "passed"],
  ]);
});
