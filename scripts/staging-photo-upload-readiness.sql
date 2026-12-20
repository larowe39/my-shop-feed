-- Read-only diagnostic for an iPhone photo upload rejected by PENCHANT Staging.
-- Before running, independently verify the SQL Editor is for PENCHANT Staging.
-- This does not prove a particular signed-in account can upload.
begin transaction read only;
set local statement_timeout = '5s';
set local lock_timeout = '2s';

with bucket as (
  select public, file_size_limit, allowed_mime_types
  from storage.buckets
  where id = 'product-images'
), policies as (
  select policyname
  from pg_catalog.pg_policies
  where schemaname = 'storage' and tablename = 'objects'
)
select
  exists (select from bucket) as bucket_exists,
  (select not public from bucket) as bucket_is_private,
  (select file_size_limit from bucket) as bucket_max_bytes,
  (select allowed_mime_types is null
    or 'image/jpeg' = any(allowed_mime_types)
    or 'image/*' = any(allowed_mime_types)
    or '*/*' = any(allowed_mime_types) from bucket) as bucket_allows_jpeg,
  (select relrowsecurity from pg_catalog.pg_class where oid = to_regclass('storage.objects')) as storage_rls_enabled,
  has_table_privilege('authenticated', to_regclass('storage.objects'), 'INSERT') as authenticated_storage_insert_grant,
  exists (select from policies where policyname = 'penchant_stage_product_image_insert') as expected_fixture_insert_policy_present,
  exists (select from policies where policyname = 'penchant_stage_product_image_scope') as expected_fixture_scope_policy_present;
commit;
