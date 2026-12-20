import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { buildLedgerSnapshotSql } from "../lib/feedbackLedgerSnapshot.mjs";
import { asLedgerViewer, openFeedbackLedgerFixture } from "./fixtures/feedback-ledger-db.mjs";

const from = "2020-11-01T00:00:00Z", until = "2020-11-02T00:00:00Z";
const fixtureAuthor = "a012be4b-0000-4000-8000-000000000001";
const fixtureViewer = "a012be4b-0000-4000-8000-000000000002";
const mint = "select public.new_ledger_request_id() as id";
const submit = "select public.accept_ledger_feedback($1,$2,$3,$4) as accepted";

test("two synthetic signed-in reports flow into one complete operator brief, without duplicate retries", async () => {
  const db = await openFeedbackLedgerFixture();
  try {
    // A fixed historical window is only for this disposable database.
    await db.exec("alter table public.feedback_ledger alter column created_at set default timestamptz '2020-11-01T12:00:00Z'");
    await assert.rejects(() => asLedgerViewer(db, null, mint), /permission denied/i);
    const asAuthor = await asLedgerViewer(db, fixtureAuthor, mint);
    const asViewer = await asLedgerViewer(db, fixtureViewer, mint);
    const authorId = asAuthor.rows[0].id;
    const viewerId = asViewer.rows[0].id;
    assert.notEqual(authorId, viewerId);
    const studio = [authorId, "post", "disliked", "I wasn’t sure I could publish without a product tag. Studio-only canary."];
    const search = [viewerId, "search", "blocked", "Search spinner kept spinning. Search-only canary."];
    // Recovery from a lost acknowledgement repeats the same normal request.
    assert.equal((await asLedgerViewer(db, fixtureAuthor, submit, studio)).rows[0].accepted, true);
    assert.equal((await asLedgerViewer(db, fixtureAuthor, submit, studio)).rows[0].accepted, true);
    assert.equal((await asLedgerViewer(db, fixtureViewer, submit, search)).rows[0].accepted, true);
    const sql = buildLedgerSnapshotSql({ from, until });
    for (const viewer of [null, fixtureAuthor, fixtureViewer]) {
      await assert.rejects(() => asLedgerViewer(db, viewer, sql), /permission denied/i);
    }
    const output = await db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      return (await tx.query(sql)).rows;
    });
    const snapshot = output[0].ledger_window;
    assert.equal(snapshot.expected, 2);
    assert.deepEqual(snapshot.rows.map(({ surface }) => surface).sort(), ["post", "search"]);
    const script = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
    const brief = spawnSync(process.execPath, [script.pathname, "--input-format", "snapshot",
      "--from", from, "--until", until, "--format", "markdown"], { input: JSON.stringify(output), encoding: "utf8" });
    assert.equal(brief.status, 0, brief.stderr);
    assert.match(brief.stdout, /Verified feedback receipts: 2\./);
    assert.match(brief.stdout, /Posting and editing \/ Optional product details unclear/);
    assert.match(brief.stdout, /Search \/ Search results not loading/);
    for (const privateValue of ["Studio-only canary", "Search-only canary", authorId, viewerId, fixtureAuthor, fixtureViewer]) {
      assert.ok(!brief.stdout.includes(privateValue));
    }
  } finally { await db.close(); }
});
