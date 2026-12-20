-- Run only in an explicitly authorized Staging SQL editor. This reads
-- schema metadata and effective grants, not product/user/feedback rows.
-- Results are evidence of the checked schema only, not a deployment approval,
-- end-to-end permission test, or confirmation of the active phone build.
begin read only;
set local statement_timeout = '5s';

with objects as (
  select
    to_regclass('public.feedback_ledger') as ledger,
    to_regclass('public.user_taste_onboarding') as onboarding,
    to_regclass('public.products') as products,
    to_regprocedure('public.new_ledger_request_id()') as mint,
    to_regprocedure('public.accept_ledger_feedback(uuid,text,text,text)') as submit,
    to_regprocedure('public.skip_taste_setup()') as taste_skip
), checks as (
  select
    coalesce((select relrowsecurity from pg_catalog.pg_class where oid = o.ledger), false) as ledger_rls,
    coalesce(
      o.ledger is not null
      and not exists (
        select 1
        from (values ('anon'), ('authenticated')) as role(name)
        where (select oid from pg_catalog.pg_roles r where r.rolname = role.name) is null
           or pg_catalog.has_any_column_privilege(role.name, o.ledger, 'SELECT,INSERT,UPDATE,REFERENCES')
           or pg_catalog.has_table_privilege(role.name, o.ledger, 'DELETE,TRUNCATE,TRIGGER')
      )
      and pg_catalog.has_table_privilege('service_role', o.ledger, 'SELECT'), false) as ledger_private_table,
    coalesce(
      o.mint is not null and o.submit is not null
      and pg_catalog.has_function_privilege('authenticated', o.mint, 'EXECUTE')
      and pg_catalog.has_function_privilege('authenticated', o.submit, 'EXECUTE')
      and not pg_catalog.has_function_privilege('anon', o.mint, 'EXECUTE')
      and not pg_catalog.has_function_privilege('anon', o.submit, 'EXECUTE')
      and (select prosecdef from pg_catalog.pg_proc where oid = o.submit), false) as ledger_signed_in_intake,
    coalesce(
      (select relrowsecurity from pg_catalog.pg_class where oid = o.onboarding)
      and pg_catalog.has_function_privilege('authenticated', o.taste_skip, 'EXECUTE')
      and not pg_catalog.has_function_privilege('anon', o.taste_skip, 'EXECUTE')
      and (select prosecdef from pg_catalog.pg_proc where oid = o.taste_skip), false) as optional_taste_schema,
    exists (
      select 1 from pg_catalog.pg_attribute a
      where a.attrelid = o.products and a.attname = 'caption' and a.attnum > 0
        and not a.attisdropped and not a.attnotnull
        and a.atttypid = 'text'::regtype
    ) and exists (
      select 1 from pg_catalog.pg_constraint k
      where k.conrelid = o.products and k.conname = 'products_caption_length'
        and k.contype = 'c' and k.convalidated
    ) as photo_caption_schema,
    coalesce((
      select pg_catalog.has_column_privilege('anon', o.products, a.attnum, 'SELECT')
      from pg_catalog.pg_attribute a
      where a.attrelid = o.products and a.attname = 'caption' and a.attnum > 0 and not a.attisdropped
    ), false) as photo_caption_direct_anon,
    coalesce((
      select pg_catalog.has_column_privilege('authenticated', o.products, a.attnum, 'SELECT')
      from pg_catalog.pg_attribute a
      where a.attrelid = o.products and a.attname = 'caption' and a.attnum > 0 and not a.attisdropped
    ), false) as photo_caption_direct_authenticated
  from objects o
)
select jsonb_build_object(
  'version', 1,
  'ledgerRls', ledger_rls,
  'ledgerPrivateTable', ledger_private_table,
  'ledgerSignedInIntake', ledger_signed_in_intake,
  'optionalTasteSchema', optional_taste_schema,
  'photoCaptionSchema', photo_caption_schema,
  'photoCaptionDirectAnon', photo_caption_direct_anon,
  'photoCaptionDirectAuthenticated', photo_caption_direct_authenticated
) as community_schema
from checks;
rollback;
