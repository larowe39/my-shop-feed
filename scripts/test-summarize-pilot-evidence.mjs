import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { summarizePilotEvidence } from "./summarize-pilot-evidence.mjs";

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
