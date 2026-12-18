-- STAGING ONLY. Run manually once, after independently verifying the SQL Editor
-- is on the exact separately authorized project. SQL cannot verify cloud project
-- identity. Configure identifiers below from disposable fixtures, never real users.
begin;
do $setup$
declare
  stage_ack constant text := 'REPLACE_WITH_STAGING_ACK';
  fixture_owner constant text := 'REPLACE_WITH_OWNER_UUID';
  fixture_control constant text := 'REPLACE_WITH_CONTROL_UUID';
  fixture_owner_email constant text := 'penchant-staging-delete@example.com';
  fixture_control_email constant text := 'penchant-staging-photo-control@example.com';
  bucket constant text := 'penchant-photo-cleanup-fixtures';
  scope text;
begin
  if stage_ack <> 'PENCHANT-PHOTO-FIXTURES:vmyxehlsuxkgfebbbzmv' then
    raise exception 'Missing explicit staging confirmation';
  end if;
  if fixture_owner = fixture_control or fixture_owner_email = fixture_control_email
     or fixture_owner_email !~ '^penchant-staging-[a-z0-9-]+@example\.com$'
     or fixture_control_email !~ '^penchant-staging-[a-z0-9-]+@example\.com$' then
    raise exception 'Requires two distinct synthetic fixture accounts';
  end if;
  if not exists (select from auth.users where id = fixture_owner::uuid and
      email = fixture_owner_email and email_confirmed_at is not null)
     or not exists (select from auth.users where id = fixture_control::uuid and
      email = fixture_control_email and email_confirmed_at is not null) then
    raise exception 'Fixture identity could not be verified';
  end if;
  if not exists (select from storage.buckets b where b.id = bucket and b.name = bucket
      and b.public is false and b.file_size_limit between 1 and 4096
      and b.allowed_mime_types = array['image/png']::text[]) then
    raise exception 'Create the dedicated private PNG-only <=4 KiB fixture bucket first';
  end if;
  if not exists (select from pg_class where oid = 'storage.objects'::regclass
      and relrowsecurity) then
    raise exception 'Storage objects must already have RLS enabled';
  end if;

  scope := format(
    'bucket_id = %L and (select auth.uid()) in (%L::uuid,%L::uuid)
      and owner_id = (select auth.uid())::text
      and name in ((select auth.uid())::text || %L, (select auth.uid())::text || %L)',
    bucket, fixture_owner, fixture_control, '/fixture-listed.png', '/fixture-orphan.png');
  -- Restrictive PUBLIC policy: even pre-existing permissive policies cannot expand
  -- access to this bucket. Other buckets are unaffected. Service roles that
  -- bypass RLS must never be used to exercise this owner-only fixture policy.
  execute format('create policy penchant_photo_fixture_scope on storage.objects
      as restrictive for all to public
      using (bucket_id <> %L or (%s))
      with check (bucket_id <> %L or (%s))', bucket, scope, bucket, scope);
  execute format('create policy penchant_photo_fixture_no_update on storage.objects
      as restrictive for update to public
      using (bucket_id <> %L) with check (bucket_id <> %L)', bucket, bucket);
  execute format('create policy penchant_photo_fixture_read on storage.objects
      for select to authenticated using (%s)', scope);
  execute format('create policy penchant_photo_fixture_upload on storage.objects
      for insert to authenticated with check (%s)', scope);
  execute format('create policy penchant_photo_fixture_remove on storage.objects
      for delete to authenticated using (%s)', scope);
end
$setup$;
commit;
