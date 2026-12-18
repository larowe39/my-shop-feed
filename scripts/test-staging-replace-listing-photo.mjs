import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
const owner = "d7915650-ffbf-4c8c-a7a7-1585f0f5f364";
const other = "dce1f651-5498-47e9-8fae-f6c342ba3ec2";
const id = i => `10000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
const path = i => owner + `/1766082975123-${i}.jpg`;
const old = owner + "/1766082975123-aa.heic";
const locator = "https://vmyxehlsuxkgfebbbzmv.supabase.co/storage/v1/object/public/product-images/";

test("replacement is atomic, owned, session-bound, unmoderated and photo-only", async t => {
  const db = new PGlite("memory://");
  t.after(() => db.close());
  await db.exec(`
    create role authenticated; create role anon;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
    create function auth.jwt() returns jsonb language sql stable as $$
      select current_setting('request.jwt.claims',true)::jsonb
    $$;
    create function auth.uid() returns uuid language sql stable as $$
      select (auth.jwt()->>'sub')::uuid
    $$;
    create table storage.buckets(id text primary key,public boolean,file_size_limit bigint);
    create table storage.objects(bucket_id text,owner_id text,name text,metadata jsonb,primary key(bucket_id,name));
    create table products(id uuid primary key,user_id uuid,image_url text,title text);
    create table product_moderation(product_id uuid,status text);
    create table product_reports(product_id uuid);
    grant select on products to authenticated;
    insert into auth.users values ('${owner}','penchant-staging-delete@example.com',now()),
      ('${other}','penchant-staging-photo-control@example.com',now());
    insert into auth.sessions values ('${id(1)}','${owner}',null),('${id(2)}','${other}',null),
      ('${id(3)}','${owner}',now()-interval '1 day');
    insert into storage.buckets values ('product-images',false,5242880);
    insert into storage.objects values
      ('product-images','${owner}','${old}','{"mimetype":"image/heic","size":100}'),
      ('product-images','${owner}','${path(1)}','{"mimetype":"image/jpeg","size":100}'),
      ('product-images','${owner}','${path(2)}','{"mimetype":"image/png","size":100}'),
      ('product-images','${other}','${path(3)}','{"mimetype":"image/jpeg","size":100}'),
      ('product-images','${owner}','${path(4)}','{"mimetype":"image/jpeg","size":5242881}');
    insert into products values ('${id(10)}','${owner}','${locator + old}','Keep title'),
      ('${id(11)}','${owner}',null,'Null fixture'),('${id(12)}','${owner}',null,'Moderated'),
      ('${id(13)}','${owner}',null,'Reported'),('${id(14)}','${other}',null,'Control');
    insert into product_moderation values ('${id(12)}','approved');
    insert into product_reports values ('${id(13)}');
  `);
  const file = await readFile(new URL("./staging/replace-staging-listing-photo.sql", import.meta.url), "utf8");
  await assert.rejects(db.exec(file), /Confirm exact staging project/);
  await db.exec("rollback");
  await db.exec(file.replace("REPLACE_WITH_STAGING_ACK", "PENCHANT-PHOTO-REPLACEMENT:vmyxehlsuxkgfebbbzmv"));
  const setActor = async (sub = owner, sid = id(1), exp = Math.floor(Date.now()/1000)+300) => {
    await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub, role: "authenticated", session_id: sid, exp })]);
  };
  const replace = (i, expected, p = path(1)) => db.query(
    "select * from public.replace_staging_listing_photo($1,$2,$3)", [id(i), expected, p]);
  await db.exec("set role authenticated");
  await setActor();
  const stale = { code: "40001" }, denied = { code: "42501" };
  await assert.rejects(replace(10,null),stale);
  for (const i of [12,13,14]) await assert.rejects(replace(i,null),denied);
  for (const p of [old,path(2),path(3),path(4),path(5),path(1)+"\n"]) await assert.rejects(replace(11,null,p),denied);
  await setActor(owner,id(3));
  await assert.rejects(replace(11,null),denied);
  await setActor(owner,id(2));
  await assert.rejects(replace(11,null),denied);
  await setActor(owner,id(1),1);
  await assert.rejects(replace(11,null),denied);
  await setActor();
  const newUrl = locator + path(1);
  assert.deepEqual((await replace(10,locator+old)).rows,[{id:id(10),image_url:newUrl}]);
  assert.deepEqual((await replace(11,null)).rows,[{id:id(11),image_url:newUrl}]);
  await assert.rejects(replace(10, locator+old),stale);
  assert.equal((await db.query("select title from products where id=$1",[id(10)])).rows[0].title,"Keep title");
  await assert.rejects(db.query("update products set image_url=null where id=$1",[id(10)]),denied);
  await db.exec("reset role; set role anon");
  await assert.rejects(replace(11,newUrl),denied);
  await db.exec(`reset role; delete from auth.sessions where id='${id(1)}'; set role authenticated`);
  await assert.rejects(replace(11,newUrl),denied);
  await db.exec("reset role");
  assert.equal((await db.query("select count(*)::int n from storage.objects")).rows[0].n,5);
  assert.equal((await db.query("select status from product_moderation")).rows[0].status,"approved");
});
