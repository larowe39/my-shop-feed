import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { buildLedgerComparisonSql, readLedgerSnapshotComparison, LEDGER_SNAPSHOT_ROW_LIMIT } from "../lib/feedbackLedgerSnapshot.mjs";
import { asLedgerViewer, openFeedbackLedgerFixture } from "./fixtures/feedback-ledger-db.mjs";

const bounds = { from: "2020-12-02T00:00:00Z", until: "2020-12-03T00:00:00Z" };
const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
const prepare = new URL("./prepare-feedback-ledger-export.mjs", import.meta.url);
const body = "Photo storage rejected the upload. Private synthetic serial XYZ-99.";

function compare(input, extra = []) {
  return spawnSync(process.execPath, [cli.pathname, "--input-format", "snapshot-comparison",
    "--from", bounds.from, "--until", bounds.until, "--format", "markdown", ...extra],
  { input: JSON.stringify(input), encoding: "utf8" });
}

test("one read snapshot compares two non-overlapping completed windows", async () => {
  const db = await openFeedbackLedgerFixture();
  try {
    await db.query(`insert into public.feedback_ledger (surface, kind, body, created_at) values
      ('post', 'blocked', $1, '2020-12-01T23:59:59.999999Z'),
      ('post', 'blocked', $1, '2020-12-02T00:00:00Z'),
      ('post', 'blocked', $1, '2020-12-02T23:00:00Z'),
      ('post', 'blocked', $1, '2020-12-03T00:00:00Z')`, [body]);
    const sql = buildLedgerComparisonSql(bounds);
    await assert.rejects(() => asLedgerViewer(db, null, sql), /permission denied/i);
    const input = await db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      return (await tx.query(sql)).rows;
    });
    const pair = readLedgerSnapshotComparison(input, bounds);
    assert.deepEqual([pair.previous.expected, pair.current.expected], [1, 2]);
    assert.equal(pair.previous.until, pair.current.from);
    const report = compare(input, ["--expected", "2", "--expected-previous", "1"]);
    assert.equal(report.status, 0, report.stderr);
    assert.match(report.stdout, /Photo upload rejected/);
    assert.doesNotMatch(report.stdout, /XYZ-99|Private synthetic/);
    for (const row of [...pair.current.rows, ...pair.previous.rows]) assert.ok(!report.stdout.includes(row.id));
    const malformed = structuredClone(input[0].ledger_comparison);
    [malformed.previous.rows[0], malformed.current.rows[0]] = [malformed.current.rows[0], malformed.previous.rows[0]];
    const wrong = compare(malformed);
    assert.equal(wrong.status, 1, "correct counts do not justify exchanging rows between windows");
    assert.equal(wrong.stdout, "");
    assert.equal(compare(input, ["--include-text"]).status, 1);
    assert.equal(compare(input, ["--expected-previous", "2"]).status, 1);
  } finally { await db.close(); }
});

test("over-limit data in either period returns neither dataset", async () => {
  const db = await openFeedbackLedgerFixture();
  try {
    await db.query(`insert into public.feedback_ledger (surface, kind, body, created_at)
      select 'post', 'blocked', $1, '2020-12-01T12:00:00Z'::timestamptz
      from generate_series(1, $2::int)`, [body, LEDGER_SNAPSHOT_ROW_LIMIT + 1]);
    await db.query("insert into public.feedback_ledger (surface, kind, body, created_at) values ('post','blocked',$1,'2020-12-02T12:00:00Z')", [body]);
    const [{ ledger_comparison: result }] = (await db.query(buildLedgerComparisonSql(bounds))).rows;
    assert.deepEqual(result, { version: "penchant-private-ledger-comparison-v1", ready: false, current: null, previous: null });
    assert.equal(compare(result).stdout, "");
  } finally { await db.close(); }
});

test("the operator CLI prepares the adjacent comparison only by explicit choice", () => {
  const out = spawnSync(process.execPath, [prepare.pathname, "--from", bounds.from, "--until", bounds.until, "--compare"],
    { encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /as ledger_comparison/);
  assert.match(out.stdout, /2020-12-01T00:00:00.000Z/);
  assert.doesNotMatch(out.stdout, /\b(?:insert|update|delete|grant)\b/i);
});
