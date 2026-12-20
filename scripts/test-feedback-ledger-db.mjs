// Apply the exact draft migration in a disposable in-memory PostgreSQL instance.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../supabase/migrations/20261220000100_add_private_feedback_ledger.sql", import.meta.url), "utf8");

test("Ledger is one-way and private; lost receipts and changed drafts behave safely", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as
        'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';`);
    await db.exec(migration);
    const mint = async () => (await db.query("select public.new_ledger_request_id() as id")).rows[0].id;
    const submit = async (id, kind = "blocked", body = "Fixture only", surface = "post") =>
      (await db.query("select public.accept_ledger_feedback($1,$2,$3,$4) as result", [id, surface, kind, body])).rows[0].result;
    const operatorRows = () => db.query("select surface, kind, body from public.feedback_ledger");
    const sampleId = "aaaaaaaa-0000-4000-8000-000000000001";
    await db.exec("set role anon");
    await assert.rejects(mint, { code: "42501" });
    await assert.rejects(submit(sampleId), { code: "42501" });
    await assert.rejects(operatorRows(), { code: "42501" });

    await db.exec("reset role; set role authenticated");
    await assert.rejects(mint, { code: "42501" });
    await assert.rejects(submit(sampleId), { code: "42501" });
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [sampleId]);
    const requestId = await mint();
    const changedDraftId = await mint();
    assert.notEqual(requestId, changedDraftId);
    await assert.rejects(submit(null), { code: "22023" });
    await assert.rejects(submit(requestId, "blocked", " \n "), { code: "23514" });
    await assert.rejects(submit(requestId, "bad"), { code: "23514" });
    await assert.rejects(submit(requestId, "blocked", "x".repeat(1001)), { code: "23514" });
    await assert.rejects(submit(requestId, "blocked", "Fixture", "raw/private/path"), { code: "23514" });
    assert.equal(await submit(requestId), true);
    assert.equal(await submit(requestId), true);
    await assert.rejects(submit(requestId, "blocked", "Different text"), { code: "22023" });
    assert.equal(await submit(changedDraftId, "suggestion", "Different text"), true);
    await assert.rejects(operatorRows(), { code: "42501" });
    for (const sql of [
      "insert into public.feedback_ledger(surface,kind,body) values ('post','blocked','no')",
      "delete from public.feedback_ledger",
      "update public.feedback_ledger set body='no'",
    ]) await assert.rejects(db.query(sql), { code: "42501" });

    await db.exec("reset role; set role service_role");
    const rows = (await operatorRows()).rows;
    assert.deepEqual(rows.sort((a, b) => a.kind.localeCompare(b.kind)), [
      { surface: "post", kind: "blocked", body: "Fixture only" },
      { surface: "post", kind: "suggestion", body: "Different text" },
    ]);
    await db.exec("reset role; insert into public.feedback_ledger(surface,kind,body) select 'post','blocked','synthetic cap seed' from generate_series(1,98); set role authenticated");
    assert.equal(await submit(requestId), true, "the cap does not hide an already committed entry");
    assert.equal(await submit(await mint()), false);
  } finally {
    await db.close();
  }
});
