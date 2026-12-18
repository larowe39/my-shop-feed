-- MANUAL STAGING FIXTURE ONLY. Verify project in SQL Editor independently;
-- this acknowledgement does not determine its host. No general product grants.
-- Run only when moderation workers for these synthetic listings are disabled
-- or idle; this RPC cannot cancel a pre-existing job bound to an old URL.
begin;
do $guard$
begin
  if 'REPLACE_WITH_STAGING_ACK' <> 'PENCHANT-PHOTO-REPLACEMENT:vmyxehlsuxkgfebbbzmv' then
    raise exception 'Confirm exact staging project';
  end if;
  if current_user <> 'postgres' then
    raise exception 'Run through the trusted staging SQL Editor owner';
  end if;
  if (select count(*) from auth.users u where u.email_confirmed_at is not null
      and (u.id,u.email) in (
        ('d7915650-ffbf-4c8c-a7a7-1585f0f5f364'::uuid,'penchant-staging-delete@example.com'),
        ('dce1f651-5498-47e9-8fae-f6c342ba3ec2'::uuid,'penchant-staging-photo-control@example.com')
      )) <> 2 then
    raise exception 'Exact confirmed staging fixture accounts are required';
  end if;
  if not exists (select from storage.buckets where id='product-images' and public is false
      and file_size_limit between 1 and 5242880) then
    raise exception 'Expected the private capped staging product-images bucket';
  end if;
  -- Check hosted schema shape without exposing Auth or object records.
  perform s.id, s.user_id, s.not_after from auth.sessions s limit 0;
  perform o.owner_id, o.name, o.bucket_id, o.metadata from storage.objects o limit 0;
  perform p.id, p.user_id, p.image_url from public.products p limit 0;
  perform m.product_id from public.product_moderation m limit 0;
  perform r.product_id from public.product_reports r limit 0;
end
$guard$;

create function public.replace_staging_listing_photo(listing_id uuid, expected_image_url text, new_object_path text)
returns table (id uuid, image_url text)
language plpgsql
security definer
set search_path = ''
set lock_timeout = '2s'
as $function$
declare
  actor uuid := auth.uid();
  claims jsonb := auth.jwt();
  fixture_email text;
  expires text := claims->>'exp';
  session_claim text := claims->>'session_id';
  replaced_url text;
  old_url text;
  mime text;
  object_size text;
begin
  fixture_email := case actor
    when 'd7915650-ffbf-4c8c-a7a7-1585f0f5f364'::uuid then 'penchant-staging-delete@example.com'
    when 'dce1f651-5498-47e9-8fae-f6c342ba3ec2'::uuid then 'penchant-staging-photo-control@example.com'
    else null end;
  if fixture_email is null or claims->>'role' is distinct from 'authenticated'
     or claims->>'sub' is distinct from actor::text
     or coalesce(session_claim,'') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
     or coalesce(expires,'') !~ '^[0-9]{1,12}$' then
    raise exception using errcode='42501', message='Photo replacement unavailable';
  end if;
  -- For a normal PostgREST caller these claims come from its verified JWT.
  -- Live owned session is required; a previously revoked JWT is insufficient.
  perform 1 from auth.sessions s join auth.users u on u.id=s.user_id
  where s.id=session_claim::uuid and s.user_id=actor
    and (s.not_after is null or s.not_after>clock_timestamp())
    and u.email=fixture_email and u.email_confirmed_at is not null
  for share of s,u;
  if not found or expires::bigint <= extract(epoch from clock_timestamp()) then
    raise exception using errcode='42501', message='Photo replacement unavailable';
  end if;
  if listing_id is null or new_object_path is null or new_object_path !~
     ('^'||actor::text||'/[0-9]{13}-[0-9a-f]{1,32}[.](jpg|png|webp)$')
     or new_object_path ~ '[[:space:]]' then
    raise exception using errcode='42501', message='Photo replacement unavailable';
  end if;

  select o.metadata->>'mimetype', o.metadata->>'size' into mime, object_size
  from storage.objects o join storage.buckets b on b.id=o.bucket_id
  where b.id='product-images' and b.public is false
    and b.file_size_limit between 1 and 5242880
    and o.name=new_object_path and o.owner_id=actor::text
  for share of o,b;
  if not found or mime is distinct from
      (case split_part(new_object_path,'.',2) when 'jpg' then 'image/jpeg'
       when 'png' then 'image/png' when 'webp' then 'image/webp' end)
      or coalesce(object_size,'') !~ '^[1-9][0-9]{0,6}$' then
    raise exception using errcode='42501', message='Photo replacement unavailable';
  end if;
  if object_size::bigint > 5242880 then
    raise exception using errcode='42501', message='Photo replacement unavailable';
  end if;

  -- Staging only: serialize the moderation/report absence checks against
  -- concurrent writes; acquire these locks before the product row (FK order).
  lock table public.product_reports, public.product_moderation in share mode;
  select p.image_url into old_url from public.products p
    where p.id=listing_id and p.user_id=actor for update;
  if not found
     or exists (select from public.product_moderation m where m.product_id=listing_id)
     or exists (select from public.product_reports r where r.product_id=listing_id)
     or expires::bigint <= extract(epoch from clock_timestamp())
     or not exists (select from auth.sessions s where s.id=session_claim::uuid and s.user_id=actor
                 and (s.not_after is null or s.not_after>clock_timestamp())) then
    raise exception using errcode='42501', message='Photo replacement unavailable';
  end if;
  if old_url is distinct from expected_image_url then
    raise exception using errcode='40001', message='Listing photo changed; reload first';
  end if;
  replaced_url := 'https://vmyxehlsuxkgfebbbzmv.supabase.co/storage/v1/object/public/product-images/' || new_object_path;
  if old_url is not distinct from replaced_url then
    raise exception using errcode='42501', message='Photo replacement unavailable';
  end if;
  return query
  update public.products p set image_url=replaced_url
  where p.id=listing_id and p.user_id=actor and p.image_url is not distinct from expected_image_url
  returning p.id, p.image_url;
end
$function$;

revoke all on function public.replace_staging_listing_photo(uuid,text,text) from public, anon, authenticated;
grant execute on function public.replace_staging_listing_photo(uuid,text,text) to authenticated;
commit;
