import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => "30000000-0000-4000-8000-" + String(n).padStart(12, "0");
const choices = [1, 2, 3, 4, 5].map(id);
const visitor = id(100);
const another = id(200);

async function setup(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql stable as
      'select nullif(current_setting(''fixture.uid'', true), '''')::uuid';`);
  await db.exec(await readFile(new URL("./fixtures/stage-setup-photo-approval-model.sql", import.meta.url), "utf8"));
  for (const photo of [...choices, id(6)]) {
    await db.query("insert into public.fixture_setup_photos values ($1,true,true,'approved')", [photo]);
  }
  const invoke = (viewer, params) => db.transaction(async (tx) => {
    await tx.exec(viewer ? "set local role authenticated" : "set local role anon");
    if (viewer !== null) await tx.query("select set_config('fixture.uid',$1,true)", [viewer]);
    const { rows } = await tx.query("select public.fixture_confirm_setup_photos($1::uuid[]) as accepted", [params]);
    return rows[0].accepted;
  });
  const receipts = async () => (await db.query("select viewer_id, photo_ids from public.fixture_setup_receipts order by viewer_id")).rows;
  return { db, invoke, receipts };
}

test("duplicate, missing, withheld, and private choices never create a setup receipt", async t => {
  const { db, invoke, receipts } = await setup(t);
  for (const subset of [null, choices.slice(0, 4), [...choices.slice(0, 4), choices[0]],
    [...choices.slice(0, 4), null], [...choices.slice(0, 4), id(7)]] ) {
    assert.equal(await invoke(visitor, subset), false);
  }
  for (const state of ["pending", "covered", "hidden"]) {
    await db.query("update public.fixture_setup_photos set review_state=$1 where photo_id=$2", [state, id(5)]);
    assert.equal(await invoke(visitor, choices), false);
  }
  await db.query("update public.fixture_setup_photos set review_state='approved', public_media=false where photo_id=$1", [id(5)]);
  assert.equal(await invoke(visitor, choices), false);
  await db.query("update public.fixture_setup_photos set public_media=true, catalog_visible=false where photo_id=$1", [id(5)]);
  assert.equal(await invoke(visitor, choices), false);
  assert.deepEqual(await receipts(), []);
  assert.equal(await invoke(visitor, [...choices.slice(0, 4), id(6)]), true);
  assert.deepEqual(await receipts(), [{ viewer_id: visitor, photo_ids: [...choices.slice(0, 4), id(6)] }]);
});

test("a lost response can be acknowledged without approving a now-covered photo for another viewer", async t => {
  const { db, invoke, receipts } = await setup(t);
  assert.equal(await invoke(visitor, [...choices].reverse()), true);
  await db.query("update public.fixture_setup_photos set review_state='covered' where photo_id=$1", [id(5)]);
  assert.equal(await invoke(visitor, choices), true);
  assert.equal(await invoke(visitor, [...choices.slice(0, 4), id(6)]), false, "a retry cannot change the first receipt");
  assert.equal(await invoke(another, choices), false);
  assert.deepEqual(await receipts(), [{ viewer_id: visitor, photo_ids: choices }]);
  await assert.rejects(invoke(null, choices), { code: "42501" });
  await assert.rejects(db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query("select * from public.fixture_setup_receipts");
  }), { code: "42501" });
});
