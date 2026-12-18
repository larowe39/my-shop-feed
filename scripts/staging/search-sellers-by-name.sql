-- MANUAL STAGING ONLY. Verify SQL Editor is open on PENCHANT Staging
-- independently; the operator confirmation below cannot verify project identity.
begin;
do $guard$
begin
  if 'REPLACE_WITH_STAGING_ACK' <> 'PENCHANT-SELLER-SEARCH:vmyxehlsuxkgfebbbzmv' then
    raise exception 'Confirm exact PENCHANT staging project before applying';
  end if;
  if getdatabaseencoding() <> 'UTF8' then
    raise exception 'Seller-name canonical normalization requires UTF8 PostgreSQL';
  end if;
  if (select count(*) from pg_class
      where oid in ('public.user_profiles'::regclass, 'public.seller_blocks'::regclass)
        and relrowsecurity) <> 2 then
    raise exception 'Expected profile and seller-block RLS';
  end if;
end
$guard$;

create function public.search_sellers_by_name(search_query text)
returns table (user_id uuid, display_name text, avatar_url text, bio text)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  needle text;
  viewer uuid := auth.uid();
begin
  -- Cap raw input before normalization/scanning, including leading whitespace.
  if viewer is null or search_query is null or char_length(search_query) not between 2 and 80 then
    return;
  end if;
  needle := lower(regexp_replace(
    normalize(btrim(search_query, E' \t\r\n'), NFD),
    U&'[\0300-\036F\1AB0-\1AFF\1DC0-\1DFF\20D0-\20FF\FE20-\FE2F]', '', 'g'));
  if char_length(needle) not between 2 and 80 then
    return;
  end if;

  return query
  -- This deliberately scans and normalizes visible profiles; LIMIT caps the
  -- output, not the scan. Production-scale rollout needs EXPLAIN/benchmarking
  -- and an indexed, consistently normalized representation if warranted.
  with normalized_profiles as (
    select p.user_id, p.display_name, p.avatar_url, p.bio,
           lower(regexp_replace(normalize(p.display_name, NFD),
             U&'[\0300-\036F\1AB0-\1AFF\1DC0-\1DFF\20D0-\20FF\FE20-\FE2F]', '', 'g')) as norm
    from public.user_profiles p
    where not exists (
      select 1 from public.seller_blocks b
      where b.viewer_id = viewer and b.seller_id = p.user_id
    )
  )
  select p.user_id, p.display_name, p.avatar_url, p.bio
  from normalized_profiles p
  -- Literal substring search: %, _ and backslash are never wildcard syntax.
  where strpos(p.norm, needle) > 0
  order by case when p.norm collate "C" = needle collate "C" then 0
                when strpos(p.norm, needle) = 1 then 1 else 2 end,
           p.norm collate "C", p.user_id
  limit 20;
end
$function$;

revoke all on function public.search_sellers_by_name(text) from public, anon, authenticated;
grant execute on function public.search_sellers_by_name(text) to authenticated;
commit;
