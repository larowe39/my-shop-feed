-- MANUAL STAGING TRIAL ONLY. Turn the client trial flag off before rollback.
-- Verify the staging project independently; this acknowledgement is not proof.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';
do $guard$
begin
  if 'REPLACE_WITH_STAGING_ACK' <> 'PENCHANT-SELLER-SEARCH-INDEX-TRIAL:vmyxehlsuxkgfebbbzmv' then
    raise exception 'Confirm exact staging project before rolling back the trial';
  end if;
end
$guard$;

-- No cascade: dependent objects cause a safe transactional failure.
drop function if exists public.search_sellers_by_name_index_trial(text);
drop index if exists public.penchant_stage_trial_seller_display_trgm;
-- Leave pg_trgm, base tables/policies, and the existing seller search untouched.
commit;
