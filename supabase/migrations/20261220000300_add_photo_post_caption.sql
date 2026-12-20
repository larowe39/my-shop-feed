-- Optional creator context. Visible only to recipients already allowed to
-- read the post; this migration does not change grants or row policies.
begin;
alter table public.products add column caption text;
alter table public.products add constraint products_caption_length
  check (caption is null or (char_length(caption) <= 280 and caption ~ '[^[:space:]]'));
comment on column public.products.caption is
  'Optional user-authored text for the photo post. Do not use for approvals, pricing, analytics, or store links.';
commit;
