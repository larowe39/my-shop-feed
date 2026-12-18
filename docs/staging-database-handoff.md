# PENCHANT staging database handoff

The repo’s historical migrations assume `public.products` exists. The minimal offline test fixture and earlier setup snippets are clues, not a source of truth. Do not use either to reconstruct production by guesswork.

## Capture schema only

1. Verify the correct source project in the Supabase dashboard and get explicit approval before access. Run [the read-only inventory](../scripts/staging-schema-inventory.sql) in that project’s SQL Editor. It uses read-only transactions and returns product columns, constraints, indexes, row-access policies and grants, trigger handler names (not definitions), image-bucket configuration and storage policies. If its registry flag is true, run the commented query separately to list migration versions only. A false registry flag does not establish that no SQL was ever applied; SQL Editor changes may not have a CLI migration entry.
2. Review the output privately before sharing it: default expressions and policy predicates may contain sensitive literals or identifiers. Do not export user or product rows, uploaded images, secrets, database credentials, or custom function bodies. If a policy or trigger depends on a custom function, note the dependency and review it separately before choosing a staging implementation. Never paste connection strings into chat.
3. Compare the snapshot with the committed files from an explicitly selected repo revision. Identify shared prefixes (currently `20260913`, `20260917`, and `20261005`) and map dependencies and already-recorded versions before proposing a new staging baseline. List duplicates locally with:
   ```sh
   git ls-files 'supabase/migrations/*.sql' | sed -E 's|.*/([0-9]+)_.*|\1|' | sort | uniq -d
   ```
   Do not reorder or rename existing migrations in production or mark them applied based on a guess. A version list alone does not show which SQL an older same-prefix file applied.

## Create and prove a staging-only baseline

- Prepare a reviewed baseline for a new, clearly separate staging project or a disposable local Supabase stack. Choose a staging baseline covering the current schema **or** bootstrap missing prerequisites then apply a reviewed, uniquely versioned staging sequence; do not apply both over the same objects. Keep existing production history untouched.
- Use staging-only public app configuration and fake test accounts, sample products and test images. Verify the project ref matches staging before any write. Leave automated moderation credentials and production scheduled workers off during ordinary smoke tests.
- Run from a blank staging instance, verify the required table/bucket/policies and all expected app migrations, then repeat from another blank staging instance. Check listing creation/upload, browsing and saves, and authenticated reporting with the actual staging database. Test the same app release on a real iPhone before inviting testers.
- Stop if the schema, intended access rules, or project identity is uncertain. This document does not authorize a database change, new service, or deployment.

Reference: [Supabase CLI migration tracking](https://supabase.com/docs/reference/cli/supabase-migration-list).
