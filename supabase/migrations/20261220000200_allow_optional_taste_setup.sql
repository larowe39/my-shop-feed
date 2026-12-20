-- Pilot candidate; preference selection stays available but not obligatory.
-- This change never reads product inventory or writes taste analytics.
begin;

create function public.skip_taste_setup()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer_id uuid := auth.uid();
begin
  if viewer_id is null then
    raise exception 'Sign-in required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.user_profiles
    where user_id = viewer_id and taste_onboarding_version = 1
  ) then
    raise exception 'Account is not eligible for this taste setup' using errcode = '42501';
  end if;

  -- Reuse the completion RPC’s lock so both paths are serialized.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(viewer_id::text, 0));

  -- No category/product choices and no synthetic event: default discovery
  -- applies until this viewer genuinely engages with the app.
  insert into public.user_taste_onboarding as state (
    user_id, version, status, selected_categories, selected_product_ids, completed_at
  ) values (viewer_id, 1, 'completed', '[]'::jsonb, '[]'::jsonb, pg_catalog.now())
  on conflict (user_id) do update set
    status = 'completed',
    selected_categories = excluded.selected_categories,
    selected_product_ids = excluded.selected_product_ids,
    completed_at = excluded.completed_at
  where state.version = 1 and state.status = 'in_progress';

  return exists (
    select 1 from public.user_taste_onboarding
    where user_id = viewer_id and version = 1 and status = 'completed'
  );
end;
$$;

revoke all on function public.skip_taste_setup() from public, anon, authenticated;
grant execute on function public.skip_taste_setup() to authenticated;

commit;
