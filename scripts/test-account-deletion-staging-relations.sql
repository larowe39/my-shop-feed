-- Rollback-only probe. Run as an administrator only in the separately approved
-- PENCHANT Staging SQL editor (project vmyxehlsuxkgfebbbzmv), never production.
-- Exercises PostgreSQL relations only. Not a migration or an Auth/Storage API test.
set local lock_timeout = '2s';
set local statement_timeout = '20s';
do $proof$
declare
  target_id uuid := gen_random_uuid();
  control_id uuid := gen_random_uuid();
  target_listing uuid := gen_random_uuid();
  control_listing uuid := gen_random_uuid();
  target_email text := 'penchant-rollback-' || target_id || '@example.com';
  control_email text := 'penchant-rollback-' || control_id || '@example.com';
  affected bigint;
begin
  begin
    -- Both IDs are generated here. The nested block is always rolled back.
    -- There are no passwords, sign-ins, email sends, or existing users involved.
    insert into auth.users (id, aud, role, email, created_at, updated_at)
    values (target_id, 'authenticated', 'authenticated', target_email, now(), now()),
           (control_id, 'authenticated', 'authenticated', control_email, now(), now());

    insert into public.products (id, title, brand, category, user_id)
    values (target_listing,'Rollback target','Fixture','Home',target_id),
           (control_listing,'Rollback control','Fixture','Home',control_id);
    insert into public.user_profiles (user_id, display_name)
    values (target_id, 'Rollback target'), (control_id, 'Rollback control')
    on conflict (user_id) do update set display_name = excluded.display_name;
    insert into public.product_likes (user_id, product_id)
    values (target_id,control_listing), (control_id,target_listing), (control_id,control_listing);
    insert into public.product_saves (user_id, product_id)
    values (target_id,control_listing), (control_id,target_listing), (control_id,control_listing);
    insert into public.product_reports (reporter_id, product_id, reason)
    values (target_id,control_listing,'other'), (control_id,target_listing,'other'), (control_id,control_listing,'other');
    insert into public.product_moderation (product_id) values (target_listing),(control_listing);
    insert into public.user_follows (follower_id, following_id) values (target_id,control_id),(control_id,target_id);
    insert into public.seller_blocks (viewer_id, seller_id) values (target_id,control_id),(control_id,target_id);
    insert into public.user_events (user_id,seller_id,product_id,event_type)
    values (target_id,control_id,control_listing,'view'),
           (control_id,target_id,control_listing,'view'),
           (control_id,control_id,target_listing,'view'),
           (control_id,control_id,control_listing,'view');

    -- Covered even if deployment-stage FK rules differ. Public records are
    -- removed first; stop immediately if the disposable account is not exact.
    delete from public.user_events where user_id=target_id or seller_id=target_id or product_id=target_listing;
    delete from public.user_follows where follower_id=target_id or following_id=target_id;
    delete from public.user_profiles where user_id=target_id;
    delete from public.products where id=target_listing and user_id=target_id;
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'Expected exactly one synthetic listing'; end if;
    delete from auth.users where id=target_id and email=target_email and encrypted_password is null;
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'Expected exactly one synthetic auth row'; end if;

    if exists (select from auth.users where id=target_id)
       or exists (select from public.products where id=target_listing or user_id=target_id)
       or exists (select from public.user_profiles where user_id=target_id)
       or exists (select from public.product_likes where user_id=target_id or product_id=target_listing)
       or exists (select from public.product_saves where user_id=target_id or product_id=target_listing)
       or exists (select from public.product_reports where reporter_id=target_id or product_id=target_listing)
       or exists (select from public.product_moderation where product_id=target_listing)
       or exists (select from public.seller_blocks where viewer_id=target_id or seller_id=target_id)
       or exists (select from public.user_follows where follower_id=target_id or following_id=target_id)
       or exists (select from public.user_events where user_id=target_id or seller_id=target_id or product_id=target_listing)
    then raise exception 'Synthetic account left at least one dependent row'; end if;

    if not exists (select from auth.users where id=control_id and email=control_email)
       or not exists (select from public.products where id=control_listing and user_id=control_id)
       or not exists (select from public.user_profiles where user_id=control_id)
       or not exists (select from public.product_likes where user_id=control_id and product_id=control_listing)
       or not exists (select from public.product_saves where user_id=control_id and product_id=control_listing)
       or not exists (select from public.product_reports where reporter_id=control_id and product_id=control_listing)
       or not exists (select from public.product_moderation where product_id=control_listing)
       or not exists (select from public.user_events where user_id=control_id and seller_id=control_id and product_id=control_listing)
    then raise exception 'Synthetic unrelated control did not survive'; end if;

    raise exception using errcode='ZX001', message='Rollback successful synthetic proof';
  exception when sqlstate 'ZX001' then
    if sqlerrm <> 'Rollback successful synthetic proof' then raise; end if;
  end;

  if exists (select from auth.users where id in (target_id, control_id))
     or exists (select from public.products where id in (target_listing, control_listing))
  then raise exception 'Rollback proof did not fully discard fixtures'; end if;
  perform set_config('penchant.deletion_probe', 'PASS: target removed, unrelated fixture preserved, both fixtures rolled back', true);
end;
$proof$;
select current_setting('penchant.deletion_probe', true) as relational_cleanup_proof;
