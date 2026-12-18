-- DISPOSABLE LOCAL PROTOTYPE ONLY. Not a deployable staging migration.
-- Register pg_trgm in PGlite and set the following GUC on the same session:
-- SET penchant.seller_search_prototype = 'disposable-local-only';
-- This is an operator confirmation, not proof that the host is disposable.
begin;
do $guard$
begin
  if current_setting('penchant.seller_search_prototype', true)
     is distinct from 'disposable-local-only' then
    raise exception 'Seller search prototype requires a confirmed disposable local database';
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

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
do $index_setup$
declare
  op_schema name;
begin
  select n.nspname into strict op_schema from pg_extension e
  join pg_namespace n on n.oid=e.extnamespace where e.extname='pg_trgm';
  -- Retain identical normalization and casing; use C only for the final key.
  execute format($index$
    create index penchant_prototype_seller_display_trgm
    on public.user_profiles using gin ((
      lower(regexp_replace(normalize(display_name, NFD),
        U&'[\0300-\036F\1AB0-\1AFF\1DC0-\1DFF\20D0-\20FF\FE20-\FE2F]', '', 'g'))
      collate "C") %I.gin_trgm_ops)
  $index$, op_schema);
end
$index_setup$;

create function public.search_sellers_by_name_indexed(search_query text)
returns table (user_id uuid, display_name text, avatar_url text, bio text)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  needle text;
  pattern text;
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

  -- Leading/trailing wildcards need an internal extractable trigram. Keep
  -- the original path for two-character and other weakly indexed queries.
  if needle collate "C" !~ '[a-z0-9]{3}' then
    return query
    select p.user_id, p.display_name, p.avatar_url, p.bio
    from public.search_sellers_by_name(search_query) p;
    return;
  end if;
  pattern := '%' || replace(replace(replace(needle, chr(92), chr(92)||chr(92)),
                                     '%', chr(92)||'%'), '_', chr(92)||'_') || '%';

  return query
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
  -- LIKE feeds the candidate index; preserve the original literal predicate.
  where p.norm collate "C" like pattern escape chr(92)
    and strpos(p.norm, needle) > 0
  order by case when p.norm collate "C" = needle collate "C" then 0
                when strpos(p.norm, needle) = 1 then 1 else 2 end,
           p.norm collate "C", p.user_id
  limit 20;
end
$function$;

revoke all on function public.search_sellers_by_name_indexed(text) from public, anon, authenticated;
grant execute on function public.search_sellers_by_name_indexed(text) to authenticated;
commit;
