-- STAGING ONLY: independently verify the selected SQL Editor project. This
-- template is not a migration and cannot verify the hosted project identity.
begin;
do $setup$
declare
  ack constant text := 'REPLACE_WITH_STAGING_ACK';
  owner_user constant uuid := 'd7915650-ffbf-4c8c-a7a7-1585f0f5f364';
  control_user constant uuid := 'dce1f651-5498-47e9-8fae-f6c342ba3ec2';
  fixture text;
  owns_product text;
  own_photo text;
  app_path constant text := '/[0-9]{13}-[0-9a-f]{1,32}[.](jpg|png|webp|heic|heif)$';
  col text;
  insert_columns constant text[] := array['title','brand','category','price','url','image_url','user_id','catalog_product_id','catalog_variant_id'];
  update_columns constant text[] := array['title','brand','category','price','url'];
begin
  if ack <> 'PENCHANT-SELLER-LISTING-WRITES:vmyxehlsuxkgfebbbzmv' then
    raise exception 'Confirm exact staging project before applying';
  end if;
  if not exists (select from auth.users where id=owner_user and email='penchant-staging-delete@example.com'
                    and email_confirmed_at is not null)
     or not exists (select from auth.users where id=control_user and email='penchant-staging-photo-control@example.com'
                    and email_confirmed_at is not null) then
    raise exception 'Confirmed synthetic fixture identities are required';
  end if;
  if not exists (select from storage.buckets where id='product-images' and name='product-images' and public is false
      and file_size_limit between 1 and 5242880
      and cardinality(allowed_mime_types)=5
      and allowed_mime_types @> array['image/jpeg','image/png','image/webp','image/heic','image/heif']::text[]) then
    raise exception 'Expected private product-images bucket';
  end if;
  if (select count(*) from pg_class where oid in ('storage.objects'::regclass, 'public.products'::regclass)
            and relrowsecurity) <> 2 then
    raise exception 'Both products and Storage must already use RLS';
  end if;
  foreach col in array insert_columns loop
    if not exists (select from pg_attribute where attrelid='public.products'::regclass
                   and attname=col and attnum>0 and not attisdropped) then
      raise exception 'Missing approved upload column: %', col;
    end if;
  end loop;
  if not has_column_privilege('authenticated','public.products','id','SELECT')
     or not has_column_privilege('authenticated','public.products','catalog_product_id','SELECT')
     or not has_column_privilege('authenticated','public.products','catalog_variant_id','SELECT') then
    raise exception 'Existing app listing read grants must remain available';
  end if;
  if not has_table_privilege('authenticated','storage.objects','SELECT')
     or not has_table_privilege('authenticated','storage.objects','INSERT') then
    raise exception 'Expected existing managed Storage API privileges';
  end if;

  fixture := format('(select auth.uid()) in (%L::uuid,%L::uuid)', owner_user, control_user);
  owns_product := format('(%s and user_id = (select auth.uid()))', fixture);
  own_photo := format('(%s and owner_id = (select auth.uid())::text
                         and name ~ (''^'' || (select auth.uid())::text || %L))', fixture, app_path);
  -- Replace broad app-client mutation grants, not existing read access/policies.
  revoke insert, update, delete, truncate on public.products from public, anon, authenticated;
  for col in select attname from pg_attribute where attrelid='public.products'::regclass
      and attnum>0 and not attisdropped loop
    execute format('revoke insert (%1$I), update (%1$I) on public.products from public, anon, authenticated', col);
  end loop;
  grant insert (title,brand,category,price,url,image_url,user_id,catalog_product_id,catalog_variant_id)
    on public.products to authenticated;
  grant update (title,brand,category,price,url) on public.products to authenticated;
  for col in select attname from pg_attribute where attrelid='public.products'::regclass
      and attnum>0 and not attisdropped loop
    if has_column_privilege('authenticated','public.products',col,'INSERT') <> (col=any(insert_columns))
       or has_column_privilege('authenticated','public.products',col,'UPDATE') <> (col=any(update_columns))
       or has_column_privilege('anon','public.products',col,'INSERT')
       or has_column_privilege('anon','public.products',col,'UPDATE') then
      raise exception 'Unexpected inherited products privileges';
    end if;
  end loop;
  if has_table_privilege('authenticated','public.products','DELETE')
     or has_table_privilege('anon','public.products','DELETE')
     or has_table_privilege('authenticated','public.products','TRUNCATE')
     or has_table_privilege('anon','public.products','TRUNCATE') then
    raise exception 'Unexpected inherited products mutation privilege';
  end if;

  execute format('create policy penchant_stage_listing_insert_guard on public.products
    as restrictive for insert to public with check (%s)', owns_product);
  execute format('create policy penchant_stage_listing_update_guard on public.products
    as restrictive for update to public using (%1$s) with check (%1$s)', owns_product);
  create policy penchant_stage_listing_no_delete on public.products
    as restrictive for delete to public using (false);
  execute format('create policy penchant_stage_listing_insert on public.products
    for insert to authenticated with check (%s)', owns_product);
  execute format('create policy penchant_stage_listing_update on public.products
    for update to authenticated using (%1$s) with check (%1$s)', owns_product);

  -- Preserve behavior in all other buckets, including other staging fixtures.
  execute format('create policy penchant_stage_product_image_scope on storage.objects
    as restrictive for all to public
    using (bucket_id <> ''product-images'' or %1$s)
    with check (bucket_id <> ''product-images'' or %1$s)', own_photo);
  create policy penchant_stage_product_image_no_delete on storage.objects
    as restrictive for delete to public using (bucket_id <> 'product-images');
  create policy penchant_stage_product_image_no_update on storage.objects
    as restrictive for update to public using (bucket_id <> 'product-images') with check (bucket_id <> 'product-images');
  execute format('create policy penchant_stage_product_image_read on storage.objects
    for select to authenticated using (bucket_id = ''product-images'' and %s)', own_photo);
  execute format('create policy penchant_stage_product_image_insert on storage.objects
    for insert to authenticated with check (bucket_id = ''product-images'' and %s)', own_photo);
end
$setup$;
commit;
