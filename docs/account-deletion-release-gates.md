# Account deletion: draft, not deployable

The Edge Function is deliberately non-destructive. Do not deploy it or enable
`EXPO_PUBLIC_ENABLE_ACCOUNT_DELETION`. No admin credentials are needed by this
draft, and it cannot confirm deletion. Evaluate the release gates below first.

## Contract and local verification

Authenticated POST to `delete-account` with exactly `{"confirmation":"DELETE"}`.
The future implementation may return HTTP 200 `{"deleted":true}` only once
the entire defined deletion is complete. This draft returns 503 for a valid
request and must never be presented as deleting the account. Authentication is
derived from the exact bearer token validated by Supabase Auth; it never takes
a target ID. A recent password AMR (within 300 seconds) is required, not the
token's issuance timestamp. Validate Supabase's real response and AMR behavior
on separate staging, including refreshed tokens and MFA accounts, before shipping.

Run `node --test scripts/test-account-deletion-server.mjs` for local handler
tests with mocked Auth. No data is mutated. Edge runtime and GoTrue integration
were not verified here. The local Node check doesn't establish deployment parity.

## Release gates

1. **Inventory on separate staging.** Run `scripts/account-deletion-inventory.sql`
   against the separately authorized staging database. It reports FK paths,
   policy/trigger names and table/column metadata, not business records. Then
   review actual ownership and retention policy for each dependency. In source,
   user-bound records include listings, likes/saves, profiles, follows,
   analytics events, reports, blocks, and taste/onboarding/ranking state.
   Confirm FK actions and every unsatisfied or non-FK relationship, including
   resources owned via text IDs, JSON, paths or denormalized values. The repo
   does not provision the authoritative `public.products` or Storage schema.
   Staging schema parity is not assumed. No production access in this task.
2. **Fence access and writes before cleanup.** Design a durable, server-controlled
   pending state, restrictive across app/API entry points, background jobs,
   Storage and all account sessions; verify token/session revocation and
   outstanding signed URLs. Deleting an Auth user alone leaves previously-issued
   JWTs valid until expiry. Invalidate or wait out outstanding signed capabilities
   and verify no new content can be written during deletion or retries. Do not
   expose any service key to clients.
3. **Delete storage using the Storage API.** The app writes
   `product-images/<user-id>/<filename>` and stores resolved URLs. Inventory all
   buckets and ownership attributes, including pre-migration metadata, objects
   uploaded before listing creation, and nullable/legacy owners. Don't infer
   ownership of arbitrary URLs or delete a shared/external source; reconcile
   ownership of ambiguous objects before proceeding. Remove objects through
   Storage, never by deleting only object metadata in SQL. Verify no remaining
   owned objects, also considering public and CDN copies and bounded retention.
4. **Use retryable, privately tracked cross-service steps.** Storage, Postgres,
   and managed Auth cannot be treated as one transaction. Record a request once
   with a durable account fence and maintain explicit pending/failed/completed state.
   Make retries and a lost response safe; preserve completion evidence without
   preserving unnecessary user data. Postgres app cleanup should be atomic and
   verify expected FK outcomes; Auth hard deletion uses supported managed APIs.
   If a step fails, never report success, and don't silently reopen a partially
   deleted account. Define a recovery and final confirmation route before launch.
5. **Run synthetic integration tests only.** Provision two mock accounts, owned
   listings/photos plus orphaned uploads, interaction records for both accounts,
   and a separate unaffected fixture. Verify successful cleanup across services,
   retained records per policy and no effect on unrelated accounts. Inject normal
   upstream failures during each phase and after confirmation write; verify
   safe retry/resume and no false success. Test concurrent duplicate submissions,
   write fencing, expired credentials, and correctness after app restart.
   Verify in disposable staging, then obtain approval before any rollout.

Primary references: [Supabase user management](https://supabase.com/docs/guides/auth/managing-user-data),
[Storage signed URL lifecycle](https://supabase.com/kb/troubleshooting/storage-uploads-continue-via-signed-urls-after-account-deletion-6be764).
