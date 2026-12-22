import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { crosscheckStagingPhotoReceipt } from "./crosscheck-staging-photo-receipt.mjs";

test("the read-only upload inventory distinguishes a missing, JPEG-blocked, or prepared fixture bucket", async (t) => {
  const db = new PGlite("memory://");
  t.after(() => db.close());
  await db.exec(`
    create role authenticated nologin;
    create schema storage;
    create table storage.buckets (id text primary key, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text);
    alter table storage.objects enable row level security;
    insert into storage.buckets values ('other', false, 555, array['image/jpeg']);
    insert into storage.objects values ('product-images', 'not-returned-this-is-private.jpg');
  `);
  const script = await readFile(new URL("./staging-photo-upload-readiness.sql", import.meta.url), "utf8");
  const read = async () => {
    const onlyRows = (await db.exec(script)).flatMap(({ rows }) => rows);
    assert.equal(onlyRows.length, 1);
    assert.equal(JSON.stringify(onlyRows).includes("not-returned"), false);
    return onlyRows[0];
  };
  const missing = await read();
  assert.equal(missing.bucket_exists, false);
  assert.equal(missing.bucket_allows_jpeg, null);
  assert.equal(missing.authenticated_storage_insert_grant, false);
  await db.exec(`insert into storage.buckets values ('product-images',false,5242880,array['image/png'])`);
  const restricted = await read();
  assert.equal(restricted.bucket_is_private, true);
  assert.equal(restricted.bucket_allows_jpeg, false);
  assert.equal(restricted.expected_fixture_insert_policy_present, false);

  await db.exec(`
    grant usage on schema storage to authenticated;
    grant insert on storage.objects to authenticated;
    create policy penchant_stage_product_image_insert on storage.objects for insert to authenticated with check (false);
    create policy penchant_stage_product_image_scope on storage.objects as restrictive for insert to authenticated with check (false);
    update storage.buckets set allowed_mime_types=array['image/*'] where id='product-images';
  `);
  const configured = await read();
  assert.equal(configured.bucket_allows_jpeg, true);
  assert.equal(configured.bucket_max_bytes, 5242880);
  assert.equal(configured.bucket_is_private, true);
  assert.equal(configured.storage_rls_enabled, true);
  assert.equal(configured.authenticated_storage_insert_grant, true);
  assert.equal(configured.expected_fixture_insert_policy_present, true);
  assert.equal(configured.expected_fixture_scope_policy_present, true);
  assert.equal("can_publish" in configured, false, "policy presence is not an authorization check");
  const report = crosscheckStagingPhotoReceipt({
    receipt:"Staging photo upload · HTTP 400 · 2026-12-21 22:15 UTC · No post attempted",
    readiness:configured, preparedJpegBytes:12288,
  });
  assert.equal(report.metadataState,"configured");
  assert.equal(report.fixtureAuthorizationVerified,false);
  assert.equal(report.causeVerified,false);
  assert.deepEqual(report.nextSteps.map(({code})=>code),["look-up-short-storage-error"]);
  await assert.rejects(db.exec(`
    set role authenticated;
    insert into storage.objects values ('product-images','synthetic-do-not-return.jpg')
  `),/row-level security/);

});
