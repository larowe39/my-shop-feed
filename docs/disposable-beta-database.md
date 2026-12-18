# PENCHANT disposable beta database test

```sh
npm ci
npm run beta:test-db
```

Uses PGlite's PostgreSQL engine in memory. After dependencies are installed the test runs offline, reads no .env or database URL, requires no Docker/account, never reaches Supabase, and discards the synthetic state after each test. The runner applies the checked-in report and seller-block migrations verbatim over a deliberately small test-only auth/products fixture. It checks authenticated reporting, the three-distinct-reporters blur trigger, product-delete cascade, and block/unblock persistence across transactions. This is complementary to the browser smoke test: neither test uses production or proves hosted roles, Supabase Auth, PostgREST, Storage, the full migration chain or an iPhone.

## Move toward a real, separate beta project

1. Keep this fixture outside `supabase/migrations/`. Never run it in an existing Supabase project: its auth schema/roles are local stand-ins, and its product table is incomplete.
2. Verify the intended Supabase **staging** project and obtain a reviewed metadata-only baseline for the app's actual product table, Storage bucket and policies. Do not copy customer accounts, product rows, photos, event logs or secrets. Reconcile migration history and repeated historical timestamp prefixes in a separately reviewed staging plan; do not change existing migration files or production history.
3. Use only the staged project's public app configuration and synthetic accounts/products. Once the real staging schema is in place, rerun the report/block journey through the app and verify blur in the feed and detail views. Check that unblock persists after refresh; do not turn on production jobs or third-party moderation providers to run this smoke test. Have the app owner confirm the target project before any schema writes.
