import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const owner = "10000000-0000-4000-8000-000000000001";
const viewer = "10000000-0000-4000-8000-000000000002";
const publicPhoto = "20000000-0000-4000-8000-000000000001";
const privatePhoto = "20000000-0000-4000-8000-000000000002";

async function make(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role fixture_reviewer;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as
      'select nullif(current_setting(''fixture.uid'', true), '''')::uuid';
    create table public.products (
      id uuid primary key, user_id uuid not null, visible boolean not null,
      fixture_public_media_confirmed boolean not null, fixture_media_revision bigint not null default 1
    );
    alter table public.products enable row level security;
    grant select on public.products to anon, authenticated;
    create policy fixture_existing_catalog on public.products for select to anon, authenticated
      using (visible or user_id = auth.uid());`);
  const sql = await readFile(new URL("./fixtures/photo-caption-read-policy.sql", import.meta.url), "utf8");
  await db.exec(sql);
  await db.query("insert into public.products (id,user_id,visible,fixture_public_media_confirmed) values ($1, $3, true, true), ($2, $3, true, false)",
    [publicPhoto, privatePhoto, owner]);
  const actor = (who, query, params = []) => db.transaction(async (tx) => {
    if (who === "anon" || who === "fixture_reviewer") {
      await tx.exec(who === "anon" ? "set local role anon" : "set local role fixture_reviewer");
    } else {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('fixture.uid', $1, true)", [who]);
    }
    return tx.query(query, params);
  });
  const read = async (who) => (await actor(who,
    "select product_id, body from public.fixture_photo_captions order by product_id")).rows;
  const review = (photo, revision, eligible = true, mediaRevision = 1) => actor("fixture_reviewer",
    `insert into public.fixture_public_caption_approvals values ($1,$2,$3,$4)
    on conflict (product_id) do update set revision=excluded.revision,
      media_revision=excluded.media_revision, eligible=excluded.eligible`, [photo, revision, mediaRevision, eligible]);
  const write = (who, photo, body) => actor(who, "insert into public.fixture_photo_captions(product_id,body) values($1,$2)", [photo, body]);
  return { db, actor, read, review, write };
}

test("only the author or an authenticated viewer of trusted public media can read a caption", async t => {
  const { db, actor, read, review, write } = await make(t);
  await write(owner, publicPhoto, "Fixture public draft");
  await write(owner, privatePhoto, "Fixture owner photo note");
  assert.equal((await read(owner)).length, 2);
  assert.deepEqual(await read(viewer), []);
  await review(publicPhoto, 1);
  await review(privatePhoto, 1);
  assert.deepEqual(await read(viewer), [{ product_id: publicPhoto, body: "Fixture public draft" }]);
  await assert.rejects(read("anon"), { code: "42501" });
  assert.equal((await actor("anon", "select id from products")).rows.length, 2,
    "caption restrictions do not remove ordinary catalog access");
  await db.query("update public.products set visible=false where id=$1", [publicPhoto]);
  assert.deepEqual(await read(viewer), [], "catalog visibility still controls the parent");
  assert.equal((await read(owner)).length, 2);
});

test("an author edit waits for review again, and withdrawal or private media removes the public copy", async t => {
  const { db, actor, read, review, write } = await make(t);
  await write(owner, publicPhoto, "Fixture first caption");
  await review(publicPhoto, 1);
  assert.equal((await read(viewer))[0].body, "Fixture first caption");
  await actor(owner, "update public.fixture_photo_captions set body=$1 where product_id=$2", ["Fixture revised caption", publicPhoto]);
  assert.equal((await read(owner))[0].body, "Fixture revised caption");
  assert.deepEqual(await read(viewer), [], "an older approval never covers changed text");
  await review(publicPhoto, 2);
  assert.equal((await read(viewer))[0].body, "Fixture revised caption");
  await review(publicPhoto, 2, false);
  assert.deepEqual(await read(viewer), []);
  await review(publicPhoto, 2);
  await db.query("update public.products set fixture_public_media_confirmed=false where id=$1", [publicPhoto]);
  assert.deepEqual(await read(viewer), []);
  await db.query("delete from public.products where id=$1", [publicPhoto]);
  assert.deepEqual(await read(owner), []);
  assert.equal((await db.query("select * from public.fixture_public_caption_approvals")).rows.length, 0);
});

test("only the review role writes approvals; ownership and caption length are enforced independently", async t => {
  const { actor, read, review, write } = await make(t);
  await assert.rejects(write(viewer, publicPhoto, "Fixture nonowner"), { code: "42501" });
  await assert.rejects(write(owner, publicPhoto, " ".repeat(4)), { code: "23514" });
  await assert.rejects(write(owner, publicPhoto, "x".repeat(281)), { code: "23514" });
  await write(owner, publicPhoto, "Fixture owner");
  await assert.rejects(actor(owner,
    "insert into public.fixture_public_caption_approvals values ($1,1,1,true)", [publicPhoto]), { code: "42501" });
  await assert.rejects(actor(owner,
    "update public.fixture_photo_captions set revision=2 where product_id=$1", [publicPhoto]), { code: "42501" });
  await review(publicPhoto, 1);
  assert.equal((await read(viewer))[0].body, "Fixture owner");
  assert.equal((await actor(viewer, "update public.fixture_photo_captions set body='not mine' where product_id=$1 returning product_id",
    [publicPhoto])).rows.length, 0);
  assert.equal((await read(owner))[0].body, "Fixture owner");
});

test("review of the old image cannot carry over to a replacement, even if the new media is public", async t => {
  const { db, actor, read, review, write } = await make(t);
  await write(owner, publicPhoto, "Fixture photo caption");
  await review(publicPhoto, 1);
  assert.equal((await read(viewer)).length, 1);
  await db.query("update public.products set fixture_media_revision=2 where id=$1", [publicPhoto]);
  assert.deepEqual(await read(viewer), []);
  assert.equal((await read(owner)).length, 1);
  await assert.rejects(actor(owner,
    "update public.products set fixture_media_revision=1 where id=$1", [publicPhoto]), { code: "42501" });
  await review(publicPhoto, 1, true, 2);
  assert.equal((await read(viewer)).length, 1);
});
