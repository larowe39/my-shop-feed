-- Select the designated PENCHANT Staging project before running this check.
-- No writes; no product names, codes, customer information, or photo data
-- returned. This is not a device, permission, or storage-upload test.
begin read only;
set local statement_timeout = '8s';

with source_fields as (
  select p.id as product_id, p.brand_id, 'direct' as source, field.code
  from public.catalog_products p
  cross join lateral (values (p.upc), (p.gtin)) as field(code)
  where coalesce(field.code, '') <> ''
  union all
  select v.product_id, p.brand_id, 'variant', field.code
  from public.catalog_product_variants v
  join public.catalog_products p on p.id = v.product_id
  cross join lateral (values (v.upc), (v.gtin)) as field(code)
  where coalesce(field.code, '') <> ''
),
digit_fields as materialized (
  select product_id, brand_id, source, code
  from source_fields
  where code ~ '^([0-9]{12}|[0-9]{13}|0[0-9]{13})$' and code !~ '^0+$'
),
supported as materialized (
  select distinct product_id, brand_id, source, lpad(code, 14, '0') as canonical
  from digit_fields
  where (
    select sum(
      substr(code, pos, 1)::integer *
      case when (length(code) - pos) % 2 = 1 then 3 else 1 end
    ) from generate_series(1, length(code)) as chars(pos)
  ) % 10 = 0
),
direct_keys as (
  select canonical, count(distinct product_id) as matched_products
  from supported where source = 'direct'
  group by canonical
),
brand_keys as (
  select brand_id, canonical, count(distinct product_id) as matched_products
  from supported group by brand_id, canonical
),
coverage as (
  select
    count(distinct product_id) filter (where source = 'direct') as products_with_direct_codes,
    count(distinct product_id) as products_with_any_supported_code
  from supported
),
catalog_count as (
  select count(*) as product_count, count(distinct brand_id) as brand_count
  from public.catalog_products
),
index_status as (
  select count(*) = 2 as product_code_indexes_present
  from pg_catalog.pg_indexes
  where schemaname = 'public' and tablename = 'catalog_products'
    and indexname in ('catalog_products_gtin_idx', 'catalog_products_upc_idx')
)
select c.product_count, c.brand_count, v.products_with_direct_codes,
  (v.products_with_any_supported_code - v.products_with_direct_codes) as products_with_variant_codes_only,
  (c.product_count - v.products_with_any_supported_code) as products_without_supported_codes,
  (select count(distinct s.product_id) from supported s
    join direct_keys d on s.canonical = d.canonical where s.source = 'direct' and d.matched_products = 1)
    as distinct_products_with_an_unambiguous_direct_code,
  (select count(*) from direct_keys where matched_products > 1) as direct_code_collisions,
  (select count(*) from brand_keys where matched_products > 1) as within_brand_code_collisions,
  i.product_code_indexes_present
from catalog_count c cross join coverage v cross join index_status i;

rollback;
