-- STAGING ONLY, manual run once. First independently verify the selected
-- project in the dashboard. SQL cannot prove which hosted project it is on.
-- Use the empty, dedicated private gateway fixture bucket, never a legacy
-- fixture bucket, product-images, existing photo paths, or production.
begin;
do $setup$
declare
  stage_ack constant text := 'REPLACE_WITH_STAGING_ACK';
  fixture_owner constant text := 'REPLACE_WITH_OWNER_UUID';
  fixture_email constant text := 'penchant-staging-delete@example.com';
  bucket constant text := 'penchant-private-photo-gateway-fixtures';
begin
  if stage_ack <> 'PENCHANT-PRIVATE-PHOTO-GATEWAY:vmyxehlsuxkgfebbbzmv' then
    raise exception 'Missing explicit staging confirmation';
  end if;
  if not exists (
    select from auth.users where id = fixture_owner::uuid
      and email = fixture_email and email_confirmed_at is not null
  ) then
    raise exception 'Fixture identity could not be verified';
  end if;
  if not exists (
    select from storage.buckets where id = bucket and name = bucket
      and public is false and file_size_limit between 1 and 4096
      and allowed_mime_types = array['image/png']::text[]
  ) then
    raise exception 'Create the dedicated private PNG-only <=4 KiB gateway fixture bucket first';
  end if;
  if exists (select from storage.objects where bucket_id = bucket) then
    raise exception 'Gateway fixture bucket must be empty before installing its policies';
  end if;
  if (select count(*) from pg_class where oid in (
    'storage.objects'::regclass, 'storage.buckets'::regclass
  ) and relrowsecurity) <> 2 then
    raise exception 'Storage object and bucket tables must already have RLS enabled';
  end if;

  -- Private object downloads and signed-link creation require SELECT.
  -- Restrictive PUBLIC policies also deny client writes and prevent an
  -- unrelated permissive policy from turning this fixture bucket public.
  -- A server-side BYPASSRLS identity is used only by the exact-path gateway
  -- and trusted staging fixture seeder; never pass it to a client.
  execute format('create policy penchant_gateway_fixture_no_client_objects
    on storage.objects as restrictive for all to public
    using (bucket_id is distinct from %L) with check (bucket_id is distinct from %L)', bucket, bucket);
  execute format('create policy penchant_gateway_fixture_no_client_bucket
    on storage.buckets as restrictive for all to public
    using (id is distinct from %L) with check (id is distinct from %L)', bucket, bucket);
end
$setup$;
commit;
