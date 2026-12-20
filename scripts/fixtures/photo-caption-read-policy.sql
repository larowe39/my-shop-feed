-- DISPOSABLE DATABASE MODEL ONLY. Not a live migration.
-- The calling schema must first create the synthetic product/catalog RLS,
-- anonymous/authenticated roles, and auth.uid(). No privileged functions.
create table public.fixture_photo_captions (
  product_id uuid primary key references public.products(id) on delete cascade,
  body text not null check (char_length(body) <= 280 and body ~ '[^[:space:]]'),
  revision bigint not null default 1 check (revision > 0)
);
create table public.fixture_public_caption_approvals (
  product_id uuid primary key references public.fixture_photo_captions(product_id) on delete cascade,
  revision bigint not null check (revision > 0),
  media_revision bigint not null check (media_revision > 0),
  eligible boolean not null default false
);
alter table public.fixture_photo_captions enable row level security;
alter table public.fixture_public_caption_approvals enable row level security;

revoke all on public.fixture_photo_captions, public.fixture_public_caption_approvals from public, anon, authenticated;
grant select on public.fixture_photo_captions, public.fixture_public_caption_approvals to authenticated;
grant insert (product_id, body), update (body), delete on public.fixture_photo_captions to authenticated;
grant select, insert, update, delete on public.fixture_public_caption_approvals to fixture_reviewer;

-- An approval entry contains no caption text. Its visibility follows the
-- ordinary catalog and a separate, trusted public-media predicate. Listing
-- ownership alone is not sufficient for writing an approval.
create policy fixture_approval_lookup on public.fixture_public_caption_approvals for select to authenticated
  using (eligible and exists (
    select 1 from public.products p
    where p.id = fixture_public_caption_approvals.product_id and p.fixture_public_media_confirmed
      and p.fixture_media_revision = fixture_public_caption_approvals.media_revision
  ));
create policy fixture_reviewers_manage_approvals on public.fixture_public_caption_approvals for all to fixture_reviewer
  using (true) with check (true);

create policy fixture_caption_read on public.fixture_photo_captions for select to authenticated using (exists (
  select 1 from public.products p where p.id = fixture_photo_captions.product_id and (
    p.user_id = (select auth.uid()) or (
      p.fixture_public_media_confirmed and exists (
        select 1 from public.fixture_public_caption_approvals a
        where a.product_id = p.id and a.revision = fixture_photo_captions.revision
          and a.media_revision = p.fixture_media_revision and a.eligible
      )
    )
  )
));
create policy fixture_caption_insert on public.fixture_photo_captions for insert to authenticated with check (exists (
  select 1 from public.products p where p.id = fixture_photo_captions.product_id and p.user_id = (select auth.uid())
));
create policy fixture_caption_update on public.fixture_photo_captions for update to authenticated using (exists (
  select 1 from public.products p where p.id = fixture_photo_captions.product_id and p.user_id = (select auth.uid())
)) with check (exists (
  select 1 from public.products p where p.id = fixture_photo_captions.product_id and p.user_id = (select auth.uid())
));
create policy fixture_caption_delete on public.fixture_photo_captions for delete to authenticated using (exists (
  select 1 from public.products p where p.id = fixture_photo_captions.product_id and p.user_id = (select auth.uid())
));

create function public.fixture_caption_increment_revision() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  if new.body is distinct from old.body then
    new.revision := old.revision + 1;
  end if;
  return new;
end;
$$;
create trigger fixture_caption_increment_revision
before update of body on public.fixture_photo_captions
for each row execute function public.fixture_caption_increment_revision();
