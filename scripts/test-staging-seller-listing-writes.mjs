import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const owner = "d7915650-ffbf-4c8c-a7a7-1585f0f5f364";
const control = "dce1f651-5498-47e9-8fae-f6c342ba3ec2";
const other = "c9b3ff31-2122-41d3-a88a-fc54dd5f73ef";
const path = (id) => id + "/1766082975123-dc123abc.png";

test("staging publisher permissions in a disposable Pg fixture", async (t) => {
  const db = new PGlite("memory://");
  t.after(() => db.close());
  await db.exec(`
    create role authenticated nologin; create role anon nologin;
    create schema auth; create schema storage;
    create table auth.users (id uuid, email text, email_confirmed_at timestamptz);
    insert into auth.users values
      ('${owner}','penchant-staging-delete@example.com',now()),
      ('${control}','penchant-staging-photo-control@example.com',null);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create table public.products (
      id uuid default gen_random_uuid() not null, user_id uuid not null, title text, brand text,
      category text, price text, url text, image_url text, created_at timestamptz default now(),
      catalog_product_id uuid, catalog_variant_id uuid
    );
    create table storage.buckets (
      id text, name text, public boolean, file_size_limit int, allowed_mime_types text[]
    );
    insert into storage.buckets values ('product-images','product-images',true,5242880,
      array['image/jpeg','image/png','image/webp','image/heic','image/heif']);
    create table storage.objects (bucket_id text, owner_id text, name text);
    alter table public.products enable row level security;
    alter table storage.objects enable row level security;
    grant usage on schema auth,storage to anon,authenticated;
    grant select, insert, update, delete, truncate on public.products to public;
    grant update (user_id,created_at), insert (created_at) on public.products to authenticated;
    grant select, insert, update, delete on storage.objects to public;
    create policy fixture_broad_products on public.products for all to public using (true) with check (true);
    create policy fixture_broad_objects on storage.objects for all to public using (true) with check (true);
    insert into storage.objects values ('unrelated-fixtures','outside','control.png');
  `);
  const tpl = await readFile(new URL("./staging-seller-listing-writes.sql", import.meta.url), "utf8");
  const script = tpl.replace("REPLACE_WITH_STAGING_ACK", "PENCHANT-SELLER-LISTING-WRITES:vmyxehlsuxkgfebbbzmv");
  await assert.rejects(db.exec(tpl), /Confirm exact staging project/);
  await db.exec("rollback");
  await assert.rejects(db.exec(script), /Confirmed synthetic fixture identities/);
  await db.exec("rollback; update auth.users set email_confirmed_at=now()");
  await assert.rejects(db.exec(script), /Expected private product-images bucket/);
  await db.exec("rollback; update storage.buckets set public=false");
  await db.exec(script);
  const as = async (id, role = "authenticated") => {
    await db.exec(`reset role; set role ${role}`);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  };
  const publish = (id, title) => db.query(`
    insert into public.products(title,brand,category,price,url,image_url,user_id,catalog_product_id,catalog_variant_id)
    values ($2,'Stage','gear','8.00',null,'stage-photo',$1,null,null) returning id,catalog_product_id,catalog_variant_id
  `, [id, title]);
  const upload = (id) => db.query("insert into storage.objects values ('product-images',$1,$2)", [id,path(id)]);
  await as(owner);
  await upload(owner);
  assert.equal((await publish(owner, "Owner fixture")).rows.length, 1);
  await as(control);
  await upload(control);
  assert.equal((await publish(control, "Control fixture")).rows.length, 1);
  assert.equal((await db.query("update public.products set title='Edited' where user_id=$1 returning title",[control])).rows[0].title,"Edited");
  assert.deepEqual((await db.query("select name from storage.objects where bucket_id='product-images'")).rows,[{name:path(control)}]);
  assert.deepEqual((await db.query("update public.products set title='Control attempt' where user_id=$1 returning title",[owner])).rows, []);
  await assert.rejects(db.query("update public.products set user_id=$1 where user_id=$2",[owner,control]), /permission denied/);
  await assert.rejects(db.query("delete from public.products where user_id=$1",[control]), /permission denied/);
  assert.deepEqual((await db.query("delete from storage.objects where name=$1 returning name",[path(control)])).rows,[]);
  assert.deepEqual((await db.query("update storage.objects set name=name where name=$1 returning name",[path(control)])).rows,[]);
  assert.equal((await db.query("select name from storage.objects where bucket_id='unrelated-fixtures'")).rows[0].name,"control.png");
  await as(other);
  await assert.rejects(publish(other,"Unapproved fixture"), /row-level security/);
  await assert.rejects(upload(other), /row-level security/);
  await as("", "anon");
  assert.deepEqual((await db.query("select name from storage.objects where bucket_id='product-images'")).rows,[]);
  await assert.rejects(publish(owner,"Signed-out fixture"), /permission denied/);
});
