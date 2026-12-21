import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { planPilotEvidenceResume, summarizePilotEvidence } from "./summarize-pilot-evidence.mjs";

const clock = (second) => `2026-12-20T06:20:${String(second).padStart(2, "0")}.000Z`;
const start = (suite, second) => ({ suite, event: "started", at: clock(second) });
const finish = (suite, second, durationMs, status = "passed") =>
  ({ suite, event: "finished", at: clock(second), durationMs, status });
const rows = (...entries) => entries.map((entry) => JSON.stringify(entry)).join("\n");

test("parallel time is counted once; duplicate receipts and unfinished starts are not successes", () => {
  const a = rows(start("first", 2), finish("first", 12, 10000), start("unfinished", 13));
  const overlap = rows(start("second", 8), finish("second", 20, 12000, "failed"));
  const later = rows(start("later", 25), finish("later", 29, 4000, "interrupted"));
  assert.deepEqual(summarizePilotEvidence([a, overlap, later, overlap, rows(start("first", 2))]), {
    scope: "finished local browser suites only",
    statuses: { passed: 1, failed: 1, interrupted: 1 },
    unfinishedStarts: 1,
    coveredMs: 22000,
  });
  assert.deepEqual(summarizePilotEvidence([rows(start("notDone", 8))]).statuses, { passed: 0, failed: 0, interrupted: 0 });
});

test("out-of-order, contradictory or wrongly attributed receipts are refused", () => {
  assert.throws(() => summarizePilotEvidence([rows(finish("first", 12, 10000))]));
  assert.throws(() => summarizePilotEvidence([rows(start("first", 12), finish("first", 10, 2000))]));
  assert.throws(() => summarizePilotEvidence([rows(start("first", 0), finish("other", 4, 4000))]));
  assert.throws(() => summarizePilotEvidence([
    rows(start("first", 0), finish("first", 4, 4000)),
    rows(start("first", 0), finish("first", 4, 4000, "failed")),
  ]));
  assert.throws(() => summarizePilotEvidence([
    rows(start("first", 0), finish("first", 4, 4000)),
    rows(start("first", 0), finish("first", 6, 6000)),
  ]), /Conflicting duplicate receipt/);
  assert.deepEqual(summarizePilotEvidence([
    rows(start("first", 0), finish("first", 4, 4000, "failed")),
    rows(start("first", 6), finish("first", 9, 3000)),
  ]).statuses, { passed: 1, failed: 1, interrupted: 0 }, "a genuine rerun has a different start");
});

test("malformed input never prints source text or partial totals", () => {
  const dir = mkdtempSync(join(tmpdir(), "penchant-evidence-reader-"));
  try {
    const file = join(dir, "bad.ndjson");
    writeFileSync(file, "PRIVATE_TEXT that is not a receipt");
    const script = new URL("./summarize-pilot-evidence.mjs", import.meta.url);
    const run = spawnSync(process.execPath, [script.pathname, file], { encoding: "utf8" });
    assert.equal(run.status, 1);
    assert.equal(run.stdout, "");
    assert.doesNotMatch(run.stderr, /PRIVATE_TEXT|bad\.ndjson/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("exact summaries reject unbound or mixed-revision evidence without partial results", () => {
  const a = "a".repeat(40), b = "b".repeat(40);
  const scope = (sourceSha) => ({ event: "source", sourceSha });
  const one = rows(scope(a), start("first", 0), finish("first", 4, 4000));
  const other = rows(scope(b), start("first", 0), finish("first", 4, 4000));
  const legacy = rows(start("second", 4), finish("second", 8, 4000));
  const result = summarizePilotEvidence([one, one], { requiredRevision: a });
  assert.equal(result.sourceSha, a);
  assert.equal(result.statuses.passed, 1);
  assert.equal(result.coveredMs, 4000);
  for (const mismatch of [other, legacy, "", rows(scope(a), scope(a))]) {
    assert.throws(() => summarizePilotEvidence([one, mismatch], { requiredRevision: a }));
  }
  const mixed = summarizePilotEvidence([one, other, legacy]);
  assert.equal(mixed.coveredMs, 8000);
  assert.equal(mixed.sourceSha, undefined, "legacy or mixed timing does not claim a revision");
});

test("the latest exact-revision attempt controls every required suite", () => {
  const sha = "a".repeat(40);
  const source = { event: "source", sourceSha: sha };
  const opts = { requiredRevision: sha, requiredSuites: ["one", "two", "three", "four", "five"] };
  const first = rows(source, start("one", 0), finish("one", 2, 2000),
    start("two", 3), finish("two", 4, 1000), start("four", 5), finish("four", 6, 1000, "failed"));
  const latest = rows(source, start("one", 8), finish("one", 9, 1000, "interrupted"),
    start("three", 10), finish("three", 12, 2000), start("two", 13));
  const truncatedCopy = rows(source, start("three", 10));
  const expected = { passed: false, required: [
    { suite: "one", status: "interrupted" }, { suite: "two", status: "unfinished" },
    { suite: "three", status: "passed" }, { suite: "four", status: "failed" },
    { suite: "five", status: "missing" },
  ] };
  for (const order of [[latest, first, truncatedCopy], [truncatedCopy, first, latest]]) {
    assert.deepEqual(summarizePilotEvidence(order, opts).gate, expected);
  }
  const recovery = rows(source, start("one", 20), finish("one", 21, 1000),
    start("two", 22), finish("two", 23, 1000), start("four", 24), finish("four", 25, 1000),
    start("five", 26), finish("five", 27, 1000));
  assert.equal(summarizePilotEvidence([recovery, latest, first], opts).gate.passed, true);
  assert.throws(() => summarizePilotEvidence([first], { requiredSuites: ["one"] }));
  assert.throws(() => summarizePilotEvidence([first], { ...opts, requiredSuites: [] }));
  assert.throws(() => summarizePilotEvidence([first], { ...opts, requiredSuites: ["one", "one"] }));
});

test("Studio release gate is missing until every exact case has passed", () => {
  const dir = mkdtempSync(join(tmpdir(), "penchant-evidence-gate-"));
  try {
    const file = join(dir, "studio.ndjson");
    const sha = "a".repeat(40);
    const source = { event: "source", sourceSha: sha };
    const names = ["studioLocalPhotoReadDeadline", "studioPhotoStorageDeadline",
      "studioPublishReceiptDeadline", "postEditLostReceiptViewer", "postEditLostReceiptNotApplied"];
    const script = new URL("./summarize-pilot-evidence.mjs", import.meta.url);
    const run = (...args) => spawnSync(process.execPath, [script.pathname, ...args, file], { encoding: "utf8" });
    const scope = ["--require-group", "studioPublishRecoveryGate", "--require-revision", sha];
    writeFileSync(file, rows(source));
    const empty = run(...scope);
    assert.equal(empty.status, 2);
    assert.deepEqual(JSON.parse(empty.stdout).gate.required, names.map((suite) => ({ suite, status: "missing" })));
    writeFileSync(file, rows(source, ...names.flatMap((suite, i) => [start(suite, i * 3), finish(suite, i * 3 + 1, 1000)])));
    assert.equal(run(...scope).status, 0);
    const wrongScope = run("--require-group", "studioPublishRecoveryGate");
    assert.equal(wrongScope.status, 1);
    assert.equal(wrongScope.stdout, "");
    const wrongRevision = run("--require-revision", "b".repeat(40), "--require-suite", names[0]);
    assert.equal(wrongRevision.status, 1);
    assert.equal(wrongRevision.stdout, "");
    const unknownSuite = run("--require-revision", sha, "--require-suite", "unknown");
    assert.equal(unknownSuite.status, 1);
    assert.equal(unknownSuite.stdout, "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test("resume plans keep latest exact passes and only propose missing, failed, or unfinished checks", () => {
  const sha = "a".repeat(40);
  const header = { event: "source", sourceSha: sha };
  const before = rows(header, start("one", 0), finish("one", 1, 1000),
    start("two", 3), finish("two", 4, 1000), start("three", 5), finish("three", 6, 1000, "failed"));
  const later = rows(header, start("two", 9));
  const options = { requiredRevision: sha, requiredSuites: ["one", "two", "three", "four"] };
  assert.deepEqual(planPilotEvidenceResume([before, later], options), {
    scope: "same-revision local browser resume plan only", sourceSha: sha, browserChecksComplete: false,
    verified: ["one"], remaining: [
      { suite: "two", status: "unfinished" }, { suite: "three", status: "failed" }, { suite: "four", status: "missing" },
    ],
    confirmOldRunnerStopped: true,
    runnerArgs: ["--suite", "two", "--suite", "three", "--suite", "four", "--keep-going", "--evidence-for", sha],
    newEvidenceFileRequired: true,
  });
  assert.throws(() => planPilotEvidenceResume([before], { ...options, requiredRevision: "b".repeat(40) }));
  assert.throws(() => planPilotEvidenceResume([before], { requiredRevision: sha }));
  assert.throws(() => planPilotEvidenceResume([before, rows(header, start("two", 3), finish("two", 9, 6000, "failed"))], options));
  const done = planPilotEvidenceResume([before], { requiredRevision: sha, requiredSuites: ["one", "two"] });
  assert.equal(done.browserChecksComplete, true);
  assert.equal(done.newEvidenceFileRequired, false);
  assert.equal(done.confirmOldRunnerStopped, false);
  assert.deepEqual(done.runnerArgs, []);
});

test("the CLI resume plan is read-only, accepts a group and does not report malformed data", () => {
  const dir = mkdtempSync(join(tmpdir(), "penchant-resume-plan-"));
  try {
    const file = join(dir, "progress.ndjson");
    const sha = "a".repeat(40);
    const source = { event: "source", sourceSha: sha };
    const script = new URL("./summarize-pilot-evidence.mjs", import.meta.url);
    const run = (...args) => spawnSync(process.execPath, [script.pathname, ...args, file], { encoding: "utf8" });
    writeFileSync(file, rows(source, start("studioLocalPhotoReadDeadline", 0), finish("studioLocalPhotoReadDeadline", 2, 2000)));
    const plan = run("--resume-plan", "--require-revision", sha, "--require-group", "studioPublishRecoveryGate");
    assert.equal(plan.status, 0);
    const parsed = JSON.parse(plan.stdout);
    assert.deepEqual(parsed.verified, ["studioLocalPhotoReadDeadline"]);
    assert.equal(parsed.browserChecksComplete, false);
    assert.equal(parsed.remaining.length, 4);
    assert.equal(parsed.newEvidenceFileRequired, true);
    const wrongRevision = run("--resume-plan", "--require-revision", "b".repeat(40), "--require-group", "studioPublishRecoveryGate");
    assert.equal(wrongRevision.status, 1);
    assert.equal(wrongRevision.stdout, "");
    const missingSelection = run("--resume-plan", "--require-revision", sha);
    assert.equal(missingSelection.status, 1);
    assert.equal(missingSelection.stdout, "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
