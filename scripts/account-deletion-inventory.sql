-- Read-only catalog metadata. Run only on approved separate staging; no business rows.
begin read only;
-- Enumerate all public columns (names alone cannot prove ownership), plus managed
-- auth/storage metadata relevant to owners and account references.
select table_schema, table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
   or (table_schema, table_name) in (('auth', 'users'), ('storage', 'objects'), ('storage', 'buckets'))
order by table_schema, table_name, ordinal_position;

-- Include recursive inbound references to auth.users and public.products.
with recursive dependencies(oid) as (
  select oid from pg_class where oid in (to_regclass('auth.users'), to_regclass('public.products'))
  union
  select fk.conrelid from pg_constraint fk
    join dependencies on fk.confrelid = dependencies.oid where fk.contype = 'f'
)
select f.conrelid::regclass as child_table, f.confrelid::regclass as parent_table,
       f.conname, pg_get_constraintdef(f.oid) as foreign_key, f.convalidated
from pg_constraint f
where f.contype = 'f' and f.confrelid in (select oid from dependencies)
order by 1, 2, 3;

-- Names only for triggers and policies: verify their behavior separately in authorized code.
select n.nspname as table_schema, c.relname as table_name, t.tgname, t.tgenabled
from pg_trigger t join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where not t.tgisinternal and n.nspname in ('public', 'auth', 'storage')
order by 1, 2, 3;

select schemaname, tablename, policyname, cmd, roles
from pg_policies where schemaname in ('public', 'storage') order by 1, 2, 3;
rollback;
