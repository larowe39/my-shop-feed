-- Read-only metadata inventory, not permission to run against a hosted project.
-- Use the independently verified staging project only after rollout approval.
-- Counts and grants do not prove row visibility or safe policy predicates.
begin transaction read only;
set local statement_timeout = '5s';
set local lock_timeout = '2s';

with relations as (
  select to_regclass('public.products') as products,
         to_regclass('public.product_moderation') as moderation
), read_policies as (
  select tablename, permissive
  from pg_catalog.pg_policies
  where schemaname = 'public' and tablename in ('products', 'product_moderation')
    and cmd in ('ALL', 'SELECT')
), moderation_fields as (
  select attr.attnum
  from relations r
  join pg_catalog.pg_attribute attr on attr.attrelid = r.moderation
  where attr.attname in ('status', 'is_hidden', 'is_blurred')
    and attr.attnum > 0 and not attr.attisdropped
), grants_by_app_role as (
  select rol.rolname,
         bool_or(pg_catalog.has_column_privilege(rol.oid, r.moderation, f.attnum, 'INSERT'))
           as can_insert_review_fields,
         bool_or(pg_catalog.has_column_privilege(rol.oid, r.moderation, f.attnum, 'UPDATE'))
           as can_update_review_fields
  from pg_catalog.pg_roles rol
  cross join relations r
  cross join moderation_fields f
  where rol.rolname in ('anon', 'authenticated')
  group by rol.rolname
)
select
  r.products is not null as products_present,
  r.moderation is not null as moderation_present,
  (select relrowsecurity from pg_catalog.pg_class where oid = r.products) as products_rls_enabled,
  (select relrowsecurity from pg_catalog.pg_class where oid = r.moderation) as moderation_rls_enabled,
  (select count(*)::integer from moderation_fields) as review_field_count,
  (select count(*)::integer from read_policies where tablename = 'products' and permissive = 'RESTRICTIVE')
    as restrictive_listing_read_policy_count,
  (select count(*)::integer from read_policies where tablename = 'product_moderation' and permissive = 'RESTRICTIVE')
    as restrictive_moderation_read_policy_count,
  (select can_insert_review_fields from grants_by_app_role where rolname = 'authenticated')
    as authenticated_review_field_insert_grant,
  (select can_update_review_fields from grants_by_app_role where rolname = 'authenticated')
    as authenticated_review_field_update_grant,
  (select can_insert_review_fields from grants_by_app_role where rolname = 'anon')
    as anon_review_field_insert_grant,
  (select can_update_review_fields from grants_by_app_role where rolname = 'anon')
    as anon_review_field_update_grant
from relations r;
commit;
