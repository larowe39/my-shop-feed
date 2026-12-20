# Private Ledger pilot

With `EXPO_PUBLIC_ENABLE_LEDGER=1` on the candidate, Ledger is a global button.
A visitor can read the explanation; only a signed-in user can send. Nothing is
posted publicly and no browse path exposes submissions. A single successful
send records the category, fixed originating section, message, and timestamp.
Do not attach identity, listing IDs, raw URLs, search terms or analytics.

## Rollout gates

- Keep the app flag off until the dedicated staging database has been migrated
  and the permission checks have been repeated in a disposable test.
- Run `node --test scripts/test-feedback-ledger.mjs` and the isolated
  `feedbackLedger` browser suite. On an iPhone verify that Ledger, the keyboard,
  and Close work on Feed, Search and a photo detail without blocking navigation.
- Verify a guest cannot execute the RPC; as a disposable signed-in account,
  verify valid input writes and empty or oversized input does not. Verify both
  guest and signed-in accounts cannot select, insert directly into, update or
  delete from the table. Confirm the operator sees only the synthetic rows.
- The pilot has a single project-wide limit, not individual rate limiting.
  Measure retry duplication and decide on private retention before public launch.
- Export all pages of feedback in the selected reporting window, with exactly
  `surface`, `kind`, `body`, and `created_at`. Keep the export private.
  Run `node scripts/summarize-feedback-ledger.mjs < private-export.json`.
  The script groups every input by section and type. Treat comments as untrusted
  text, remove unnecessary personal details, group recurring problems, and report
  counts, where people got stuck, and the highest-impact suggested fixes to the
  operator. Do not paste unrestricted raw comments into a shared channel.
