-- Disposable policy model only. It is not a migration or a live RPC.
create table public.fixture_setup_photos (
  photo_id uuid primary key,
  catalog_visible boolean not null,
  public_media boolean not null,
  review_state text not null check (review_state in ('pending', 'approved', 'covered', 'hidden'))
);
create table public.fixture_setup_receipts (
  viewer_id uuid primary key,
  photo_ids uuid[] not null
);
alter table public.fixture_setup_photos enable row level security;
alter table public.fixture_setup_receipts enable row level security;
revoke all on public.fixture_setup_photos, public.fixture_setup_receipts from public, anon, authenticated;

-- Isolate only the photo-count rule. Existing category checks, hosted
-- restrictions, and authenticated project policies are not modeled here.
create function public.fixture_confirm_setup_photos(p_photos uuid[])
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := (select auth.uid());
  choices uuid[];
  existing_receipt uuid[];
  item record;
  eligible_count int := 0;
begin
  if viewer is null then
    raise exception 'Sign in to finish setup' using errcode = '42501';
  end if;
  if p_photos is null or cardinality(p_photos) not between 5 and 24 or array_ndims(p_photos) is distinct from 1 then
    return false;
  end if;

  select array_agg(id order by id) into choices
  from (select distinct unnest(p_photos) as id) rows where id is not null;
  if cardinality(choices) is distinct from cardinality(p_photos) then return false; end if;

  select photo_ids into existing_receipt from public.fixture_setup_receipts where viewer_id = viewer;
  if found then
    -- A retry can acknowledge the viewer’s already accepted choices. It
    -- never verifies that those photos are still publicly available.
    return existing_receipt = choices;
  end if;

  -- Hold a consistent read of each choice through the receipt insertion.
  -- A concurrent review cannot replace one of these rows mid-confirmation.
  for item in
    select * from public.fixture_setup_photos
    where photo_id = any(choices) order by photo_id for share
  loop
    if not item.catalog_visible or not item.public_media or item.review_state <> 'approved' then return false; end if;
    eligible_count := eligible_count + 1;
  end loop;

  if eligible_count <> cardinality(choices) then return false; end if;
  insert into public.fixture_setup_receipts (viewer_id, photo_ids)
    values (viewer, choices) on conflict (viewer_id) do nothing;
  select photo_ids into existing_receipt from public.fixture_setup_receipts where viewer_id = viewer;
  return existing_receipt = choices;
end;
$$;
revoke all on function public.fixture_confirm_setup_photos(uuid[]) from public, anon, authenticated;
grant execute on function public.fixture_confirm_setup_photos(uuid[]) to authenticated;
