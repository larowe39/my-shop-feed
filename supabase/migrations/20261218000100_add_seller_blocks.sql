-- Per-viewer preference. Public product/profile policies remain unchanged;
-- clients apply the viewer's block list while presenting seller listings.
create table public.seller_blocks (
  viewer_id uuid not null references auth.users(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (viewer_id, seller_id),
  constraint seller_blocks_not_self check (viewer_id <> seller_id)
);

create index seller_blocks_seller_idx on public.seller_blocks (seller_id);

alter table public.seller_blocks enable row level security;
revoke all on table public.seller_blocks from anon, authenticated;
grant select, insert, delete on table public.seller_blocks to authenticated;

create policy "Viewers can read their own seller blocks"
  on public.seller_blocks for select to authenticated
  using ((select auth.uid()) = viewer_id);

create policy "Viewers can add their own seller blocks"
  on public.seller_blocks for insert to authenticated
  with check ((select auth.uid()) = viewer_id);

create policy "Viewers can remove their own seller blocks"
  on public.seller_blocks for delete to authenticated
  using ((select auth.uid()) = viewer_id);
