# Accent-aware seller lookup (staging preparation)

The existing Search screen can use a read-only, accent-insensitive seller
name lookup for signed-in testers. For example, "cafe noel" and "Café Noël"
can both return the seller Café Noël. Seller name typo matching is not part
of this change. The existing name/bio lookup still runs, so ordinary search
works if the new function isn't installed. Results are deduplicated and
checked against the viewer's seller blocks.

The client opt-in is `EXPO_PUBLIC_ENABLE_ACCENT_SELLER_SEARCH=1` and only
takes effect against the exact PENCHANT Staging URL
`https://vmyxehlsuxkgfebbbzmv.supabase.co`. Guests and other projects
retain the existing lookup. Use only staging's public client key in the app.

## Local checks

```sh
node --test scripts/test-staging-accent-seller-search.mjs
PENCHANT_SMOKE_ACCENT_SELLERS=1 npm run beta:smoke:web
npm run beta:smoke:web
```

The staging hostname is intercepted and routed to fake data on loopback.
The test does not reach Supabase or mutate live data. It checks accented
and plain input, duplicate suppression, and fallback when the function is
not installed. Disposable database tests check the actual SQL separately.

## Before enabling on hosted staging

1. Verify the signed-in Supabase Dashboard project is **PENCHANT Staging**
   with reference `vmyxehlsuxkgfebbbzmv`. Review the manual SQL and never
   add it to the automatic production migrations. Existing profile privacy
   and seller block policies must be present and unchanged.
2. In a reviewed copy of
   [scripts/staging/search-sellers-by-name.sql](../scripts/staging/search-sellers-by-name.sql),
   replace `REPLACE_WITH_STAGING_ACK` with
   `PENCHANT-SELLER-SEARCH:vmyxehlsuxkgfebbbzmv` only after independently
   verifying the project. The guard is an operator acknowledgement, not
   an automated project identity check. Apply only that SQL, then enable
   the client flag in a staging build. Use synthetic sellers and buyers. Check that the exact
   accented and plain names work, blocked sellers remain hidden, and the
   legacy search works with the flag off. Verify no guest can call the RPC.
3. Inspect the query plan before broader rollout. The result count is
   capped, but the normalized substring lookup may scan visible profiles.
   Do not treat a capped response as proof of scalable database performance.

To turn off the preview, unset the client flag. If rollback of the SQL is
needed, remove only the new function from the verified staging project:
`drop function public.search_sellers_by_name(text);` No table data or
existing profile policies are changed by the new SQL.

Hosted staging and iPhone verification remain separate steps.
