import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { buildLedgerSnapshotSql, LEDGER_SNAPSHOT_ROW_LIMIT, readLedgerSnapshot } from "../lib/feedbackLedgerSnapshot.mjs";
import { asLedgerViewer, openFeedbackLedgerFixture } from "./fixtures/feedback-ledger-db.mjs";

const from = "2020-11-01T00:00:00Z";
const until = "2020-11-02T00:00:00Z";
const bounds = { from, until };
const body = "Test-only text about a post. Private fixture.";
const id = "edf00000-0000-4000-8000-000000000001";
const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
const generate = new URL("./prepare-feedback-ledger-export.mjs", import.meta.url);

function runSnapshot(input, more = []) {
  return spawnSync(process.execPath, [cli.pathname, "--input-format", "snapshot", "--from", from,
    "--until", until, "--format", "markdown", ...more], { input: JSON.stringify(input), encoding: "utf8" });
}

test("a single operator snapshot includes [start,end) and produces a count-only brief", async () => {
  const db = await openFeedbackLedgerFixture();
  try {
    await db.query(`insert into public.feedback_ledger (surface, kind, body, created_at) values
      ('post', 'blocked', $1, '2020-10-31T23:59:59.999999Z'),
      ('post', 'blocked', $1, '2020-11-01T00:00:00.000000Z'),
      ('search', 'disliked', $1, '2020-11-01T23:59:59.999999Z'),
      ('post', 'suggestion', $1, '2020-11-02T00:00:00.000000Z')`, [body]);
    const sql = buildLedgerSnapshotSql(bounds);
    await assert.rejects(() => asLedgerViewer(db, null, sql), /permission denied/i);
    await assert.rejects(() => asLedgerViewer(db, id, sql), /permission denied/i);
    const input = await db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      return (await tx.query(sql)).rows;
    });
    const envelope = input[0].ledger_window;
    assert.equal(envelope.expected, 2);
    assert.deepEqual(envelope.rows.map((r) => r.kind), ["blocked", "disliked"]);
    assert.equal(readLedgerSnapshot(envelope, bounds).expected, 2);
    const report = runSnapshot(input, ["--expected", "2"]);
    assert.equal(report.status, 0, report.stderr);
    assert.match(report.stdout, /Verified feedback receipts: 2\./);
    assert.doesNotMatch(report.stdout, /Test-only text|Private fixture/);
    for (const row of envelope.rows) assert.ok(!report.stdout.includes(row.id));
    for (const bad of [
      { ...envelope, closed: false }, { ...envelope, overflow: true },
      { ...envelope, rows: envelope.rows.slice(0, 1) },
      { ...envelope, from: "2020-11-01T00:00:01.000Z" },
      { ...envelope, rows: [envelope.rows[0], envelope.rows[0]] },
      { ...envelope, rows: [envelope.rows[0], { ...envelope.rows[1], created_at: until }] },
      { ...envelope, rows: [envelope.rows[0], { ...envelope.rows[1], unexpected: "TEST-CANARY" }] },
    ]) {
      const refused = runSnapshot(bad);
      assert.equal(refused.status, 1);
      assert.equal(refused.stdout, "");
      assert.doesNotMatch(refused.stderr, /Test-only|TEST-CANARY/);
    }
    assert.equal(runSnapshot(envelope, ["--include-text"]).status, 1);
    assert.equal(runSnapshot(envelope, ["--expected", "1"]).status, 1);
  } finally { await db.close(); }
});

test("an unclosed or overflow window returns no raw rows", async () => {
  const db = await openFeedbackLedgerFixture();
  try {
    await db.query(`insert into public.feedback_ledger (surface, kind, body, created_at)
      select 'post', 'blocked', $1, '2020-11-01T12:00:00Z'::timestamptz
      from generate_series(1, $2::int)`, [body, LEDGER_SNAPSHOT_ROW_LIMIT + 1]);
    const [{ ledger_window: overflow }] = (await db.query(buildLedgerSnapshotSql(bounds))).rows;
    assert.deepEqual([overflow.closed, overflow.overflow, overflow.expected, overflow.rows], [true, true, null, []]);
    const [{ ledger_window: open }] = (await db.query(buildLedgerSnapshotSql({ from, until: "2999-11-02T00:00:00Z" }))).rows;
    assert.deepEqual([open.closed, open.overflow, open.expected, open.rows], [false, false, null, []]);
    assert.equal(runSnapshot(overflow).status, 1);
  } finally { await db.close(); }
});

test("prepare CLI emits one read-only query for canonical boundaries only", () => {
  const valid = spawnSync(process.execPath, [generate.pathname, "--from", from, "--until", until], { encoding: "utf8" });
  assert.equal(valid.status, 0, valid.stderr);
  assert.match(valid.stdout, /where r.end_at <= pg_catalog.now/);
  assert.match(valid.stdout, /limit 501/);
  assert.doesNotMatch(valid.stdout, /\b(?:insert|update|delete|alter|grant)\b/i);
  for (const invalid of ["2020-02-31T00:00:00Z", "0000-01-01T00:00:00Z", "2020-11-01T00:00:00", until, from + " extra"]) {
    const rejected = spawnSync(process.execPath, [generate.pathname, "--from", invalid, "--until", until], { encoding: "utf8" });
    assert.equal(rejected.status, 1);
    assert.equal(rejected.stdout, "");
  }
});

test("accepts the database character limit without printing multibyte feedback", () => {
  const text = "\u{1f4f7}".repeat(1000);
  const snapshot = {
    version: "penchant-private-ledger-window-v1", from: "2020-11-01T00:00:00.000Z",
    until: "2020-11-02T00:00:00.000Z", closed: true, overflow: false, expected: 1,
    rows: [{ id, surface: "post", kind: "suggestion", body: text, created_at: from }],
  };
  const accepted = runSnapshot(snapshot);
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.match(accepted.stdout, /Verified feedback receipts: 1\./);
  assert.ok(!accepted.stdout.includes(text[0]));
  snapshot.rows[0].body = text + "a";
  const rejected = runSnapshot(snapshot);
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stdout, "");
});
