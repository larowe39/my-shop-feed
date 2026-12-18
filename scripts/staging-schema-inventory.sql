-- PENCHANT staging inventory. Run only in the owner-confirmed Supabase project.
-- Returns schema and bucket configuration, not account, listing or storage object rows.
-- Review the output for sensitive literals before sharing; do not commit the output.
begin transaction read only;
set local statement_timeout = '10s';
set local lock_timeout = '2s';

with products as (
  select c.oid, c.relowner, c.relacl, c.relkind, c.relrowsecurity, c.relforcerowsecurity
  from pg_catalog.pg_class c
  where c.oid = to_regclass('public.products')
),
product_columns as (
  select a.attnum, a.attname as name, pg_catalog.format_type(a.atttypid, a.atttypmod) as type,
    not a.attnotnull as nullable, a.attidentity as identity_kind, a.attgenerated as generated_kind,
    pg_catalog.pg_get_expr(d.adbin, d.adrelid) as default_or_generated_expression
  from products p
  join pg_catalog.pg_attribute a on a.attrelid = p.oid
  left join pg_catalog.pg_attrdef d on d.adrelid = p.oid and d.adnum = a.attnum
  where a.attnum > 0 and not a.attisdropped
),
product_constraints as (
  select c.conname as name, c.contype as type, c.convalidated as validated,
    pg_catalog.pg_get_constraintdef(c.oid) as definition
  from pg_catalog.pg_constraint c
  join products p on c.conrelid = p.oid
),
product_indexes as (
  select x.indexname as name, x.indexdef as definition
  from pg_catalog.pg_indexes x where x.schemaname = 'public' and x.tablename = 'products'
),
product_policies as (
  select policyname, permissive, roles, cmd, qual, with_check
  from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'products'
),
product_grants as (
  select case when a.grantee = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee) end as grantee,
    pg_catalog.pg_get_userbyid(a.grantor) as grantor, a.privilege_type, a.is_grantable
  from products p
  cross join lateral pg_catalog.aclexplode(coalesce(p.relacl, pg_catalog.acldefault('r', p.relowner))) a
),
product_triggers as (
  select t.tgname as name, t.tgenabled as enabled, t.tgfoid::regprocedure::text as handler
  from pg_catalog.pg_trigger t
  join products p on t.tgrelid = p.oid
  where not t.tgisinternal
),
bucket_config as (
  select id, name, public, file_size_limit, allowed_mime_types
  from storage.buckets where id = 'product-images'
),
storage_policies as (
  -- Include generic rules: not every policy affecting product-images mentions it literally.
  select tablename, policyname, permissive, roles, cmd, qual, with_check
  from pg_catalog.pg_policies where schemaname = 'storage' and tablename in ('buckets', 'objects')
)
select jsonb_pretty(jsonb_build_object(
  'public_products', (select jsonb_build_object('kind', p.relkind, 'owner', pg_catalog.pg_get_userbyid(p.relowner),
    'rls_enabled', p.relrowsecurity, 'rls_forced', p.relforcerowsecurity) from products p),
  'product_columns', coalesce((select jsonb_agg(to_jsonb(c) order by c.attnum) from product_columns c), '[]'::jsonb),
  'product_constraints', coalesce((select jsonb_agg(to_jsonb(c) order by c.name) from product_constraints c), '[]'::jsonb),
  'product_indexes', coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from product_indexes x), '[]'::jsonb),
  'product_policies', coalesce((select jsonb_agg(to_jsonb(p) order by p.policyname) from product_policies p), '[]'::jsonb),
  'product_grants', coalesce((select jsonb_agg(to_jsonb(g) order by g.grantee, g.privilege_type, g.grantor) from product_grants g), '[]'::jsonb),
  'product_triggers', coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from product_triggers t), '[]'::jsonb),
  'product_images_bucket', (select to_jsonb(b) from bucket_config b),
  'storage_policies', coalesce((select jsonb_agg(to_jsonb(p) order by p.tablename, p.policyname) from storage_policies p), '[]'::jsonb),
  'migration_registry_exists', to_regclass('supabase_migrations.schema_migrations') is not null
)) as staging_inventory;
commit;

-- If migration_registry_exists is true, run the following as a separate query.
-- Do not request the statements column; it can contain seed content.
-- begin transaction read only;
-- set local statement_timeout = '10s';
-- select version from supabase_migrations.schema_migrations order by version;
-- commit;
