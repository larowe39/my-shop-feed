import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const bucket = "penchant-photo-cleanup-fixtures";
const owner = "10000000-0000-4000-8000-000000000001";
const control = "10000000-0000-4000-8000-000000000002";
const other = "10000000-0000-4000-8000-000000000003";
const email = "penchant-staging-delete@example.com";
const controlEmail = "penchant-staging-photo-control@example.com";
const listed = (id) => id + "/fixture-listed.png";
const orphan = (id) => id + "/fixture-orphan.png";

test("private fixture policy guards and owner cleanup on disposable Postgres", async (t) => {
  const db = new PGlite("memory://");
  t.after(() => db.close());
  await db.exec(`
    create role authenticated;
    create role anon;
    create schema auth;
    create schema storage;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    insert into auth.users values
      ('${owner}', '${email}', now()), ('${control}', '${controlEmail}', now());
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table storage.buckets (
       id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
    );
    insert into storage.buckets values ('${bucket}', '${bucket}', true, 4096, array['image/png']);
    create table storage.objects (
      bucket_id text not null, name text not null, owner_id text, primary key(bucket_id,name)
    );
    alter table storage.objects enable row level security;
    grant usage on schema auth, storage to authenticated, anon;
    grant select, insert, delete, update on storage.objects to authenticated, anon;
    create policy disposable_existing_general_access on storage.objects for all to public
      using (true) with check (true);
    insert into storage.objects values ('unrelated-fixtures','control','${other}');
  `);
  const base = await readFile(new URL("./staging-photo-cleanup-policies.sql", import.meta.url), "utf8");
  const install = base.replace("REPLACE_WITH_STAGING_ACK", "PENCHANT-PHOTO-FIXTURES:vmyxehlsuxkgfebbbzmv")
    .replace("REPLACE_WITH_OWNER_UUID", owner).replace("REPLACE_WITH_CONTROL_UUID", control);

  await assert.rejects(db.exec(base), /Missing explicit staging confirmation/);
  await db.exec("rollback");
  await assert.rejects(db.exec(install), /dedicated private PNG-only/);
  await db.exec(`rollback; update storage.buckets set public=false where id='${bucket}';`);
  await db.exec(install);
  const actor = async (id, role = "authenticated") => {
    await db.exec(`reset role; set role ${role};`);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  };
  const add = (name, id) => db.query("insert into storage.objects values ($1,$2,$3)", [bucket, name, id]);
  const read = async () => (await db.query("select name from storage.objects where bucket_id = $1 order by name", [bucket])).rows.map(x => x.name);
  const remove = async (name) => (await db.query("delete from storage.objects where bucket_id = $1 and name = $2 returning name", [bucket, name])).rows.map(x => x.name);

  await actor(owner);
  await add(listed(owner), owner);
  await add(orphan(owner), owner);
  await assert.rejects(add(owner + "/unexpected.png", owner), /row-level security/);
  await actor(control);
  await add(listed(control), control);
  assert.deepEqual(await read(), [listed(control)]);
  assert.deepEqual(await remove(listed(owner)), []);
  await actor(other);
  assert.deepEqual(await read(), []);
  await actor("", "anon");
  assert.deepEqual(await read(), []);
  assert.deepEqual((await db.query("select name from storage.objects where bucket_id='unrelated-fixtures'")).rows, [{name: "control"}]);
  await actor(owner);
  assert.deepEqual(await read(), [listed(owner), orphan(owner)]);
  const update = await db.query("update storage.objects set name=$1 where name=$2 returning name", [owner + "/changed.png", listed(owner)]);
  assert.deepEqual(update.rows, []);

  // PostgreSQL policy transaction scope only: not Storage API or byte rollback.
  await db.exec("begin");
  assert.deepEqual(await remove(listed(owner)), [listed(owner)]);
  await db.exec("rollback");
  assert.deepEqual(await read(), [listed(owner), orphan(owner)]);
  assert.deepEqual(await remove(listed(owner)), [listed(owner)]);
  assert.deepEqual(await remove(orphan(owner)), [orphan(owner)]);
  assert.deepEqual(await remove(orphan(owner)), []);
  await actor(control);
  assert.deepEqual(await read(), [listed(control)]);
});
