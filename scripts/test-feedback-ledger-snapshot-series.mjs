import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { buildLedgerSnapshotSql, readLedgerSnapshotSeries } from "../lib/feedbackLedgerSnapshot.mjs";
import { openFeedbackLedgerFixture } from "./fixtures/feedback-ledger-db.mjs";

const from = "2020-11-01T00:00:00Z", middle = "2020-11-02T00:00:00Z", until = "2020-11-03T00:00:00Z";
const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
const body = "Private fixture: Photo storage rejected the upload.";

function report(input, extra = []) {
  return spawnSync(process.execPath, [cli.pathname, "--input-format", "snapshot-series", "--from", from,
    "--until", until, "--format", "markdown", ...extra], { input: JSON.stringify(input), encoding: "utf8" });
}

test("over 500 receipts can be counted from adjacent complete snapshots", async () => {
  const db = await openFeedbackLedgerFixture();
  try {
    for (const [when, count] of [[from, 251], [middle, 250]]) {
      await db.query(`insert into public.feedback_ledger (surface, kind, body, created_at)
        select 'post', 'blocked', $1, $2::timestamptz from generate_series(1, $3::int)`, [body, when, count]);
    }
    const combined = (await db.query(buildLedgerSnapshotSql({ from, until }))).rows[0].ledger_window;
    assert.equal(combined.overflow, true);
    assert.deepEqual(combined.rows, []);
    const one = (await db.query(buildLedgerSnapshotSql({ from, until: middle }))).rows;
    const two = (await db.query(buildLedgerSnapshotSql({ from: middle, until }))).rows;
    const series = [one, two[0]];
    assert.equal(readLedgerSnapshotSeries(series, { from, until }).expected, 501);
    const out = report(series, ["--expected", "501"]);
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /Verified feedback receipts: 501\./);
    assert.match(out.stdout, /2 verified adjacent snapshots, read separately/);
    assert.doesNotMatch(out.stdout, /Private fixture/);
    assert.ok(!out.stdout.includes(one[0].ledger_window.rows[0].id));
    assert.equal(report(series, ["--include-text"]).status, 1);
    assert.equal(report(series, ["--expected", "500"]).status, 1);

    const duplicate = structuredClone(two[0].ledger_window);
    duplicate.rows[0].id = one[0].ledger_window.rows[0].id;
    for (const invalid of [[two, one], [one], [one, one], [one, duplicate],
      [one, { ...two[0].ledger_window, from: "2020-11-02T00:00:01.000Z" }],
      [one, { ...two[0].ledger_window, overflow: true }]]) {
      const rejected = report(invalid);
      assert.equal(rejected.status, 1);
      assert.equal(rejected.stdout, "");
      assert.doesNotMatch(rejected.stderr, /Private fixture/);
    }
  } finally { await db.close(); }
});
