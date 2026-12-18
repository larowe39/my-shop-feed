# PENCHANT seller index: staging trial plan

Prepared, not installed. The active staging seller lookup and the
production app remain unchanged. This trial compares the current
accent-aware staging RPC with an indexed RPC limited to one confirmed
synthetic viewer. It does not switch ordinary staging buyers.

## Review and preflight before any hosted change

1. Open **PENCHANT Staging**, project `vmyxehlsuxkgfebbbzmv`, and verify
   the exact project independently in the Dashboard. Do not run on a
   production branch, under migrations, or from a guessed URL.
2. Confirm the baseline seller RPC and both profile/block visibility
   rules are present. Confirm `pg_trgm` is already enabled; if absent,
   stop and review enabling it separately. No script installs an
   extension on a shared database. Choose a quiet test window: the
   transactional index build can lock seller writes. The draft has a
   2-second lock timeout and a 60-second statement timeout; abort the
   trial rather than extending either without a review.
3. Prepare confirmed temporary accounts: reserved viewer
   `penchant-staging-search-viewer@example.com` plus a separate seller
   with a unique accented name. Prior acceptance fixtures were removed.
   Verify the viewer UUID and seller identity. Use staging's public key,
   no privileged key in the app.

## Install and verify a private comparison

Review [manual install SQL](../scripts/staging/install-seller-search-index-trial.sql).
In a temporary reviewed copy, replace the staging acknowledgement with
`PENCHANT-SELLER-SEARCH-INDEX-TRIAL:vmyxehlsuxkgfebbbzmv`. Replace all
`REPLACE_WITH_SEARCH_VIEWER_UUID` markers with the newly confirmed
fixture viewer UUID. The acknowledgement is an operator check, not
proof of project identity. Review the resulting diff, then execute only
on the confirmed staging project after a separate go-ahead.

The new RPC is `search_sellers_by_name_index_trial`; an alternate
authenticated account must receive permission denied and a guest must
not be able to execute it. Verify the original RPC still works. To test
with a block, use only a relationship between the two temporary staging
accounts. Verify the seller disappears in both variants, then restore
the fixture's starting block state before timing.

Use the environment variables in the [app acceptance runbook](staging-seller-search-app-acceptance.md)
plus:

- `PENCHANT_SELLER_INDEX_TRIAL_ACK=COMPARE-APP-INDEX-STAGING`
- `PENCHANT_SELLER_INDEX_TRIAL_VIEWER_ID`: the exact UUID pinned in SQL.

```sh
node scripts/staging/seller-search-app-acceptance.mjs --index-trial
```

The runner exports two temporary Expo web builds, current first and trial
second. Only the trial build opts in, and only the pinned, signed-in
staging account can choose the new lookup. The harness forwards only
allowlisted requests, simulates profile/analytics writes, and never
prints seller records or credentials. It measures typing to visible
result (including debounce, network, and both seller requests), after
warming each spelling. It prints median and slowest results for six
samples per variant and fails if either RPC does not return HTTP 200,
the visible fixture is missing, or ordered seller IDs differ.
A sparse staging sample answers correctness and app wiring, not
production-scale performance; six measurements are not a load test.
Don't cut over on one faster sample. Verify actual authenticated query
plans and repeat with representative data before recommending rollout.

## Cleanup

Close the temporary comparison builds (or turn the trial client flag
off). Review the [manual rollback SQL](../scripts/staging/rollback-seller-search-index-trial.sql)
with the same staging acknowledgement. It removes only the trial RPC and
index, leaving the active lookup and the trigram extension alone. Verify
the current staging search still works, then remove the exact temporary
accounts and any test-only rows. Don't change production.

## Local rehearsal (no hosted writes)

```sh
node scripts/staging/seller-search-app-acceptance.mjs
node --test scripts/test-seller-search-mode.mjs scripts/test-staging-seller-index-trial-runner.mjs scripts/test-staging-seller-search-index-trial.mjs
PENCHANT_SMOKE_SELLER_INDEX_TRIAL=1 npm run beta:smoke:web
```

## Hosted trial completed 2026-12-18

Enabled `pg_trgm` in PENCHANT Staging with approval and installed the
temporary index and fixture-only RPC. The hosted API denied a guest
(HTTP 401) and the separate signed-in synthetic seller (HTTP 403).
Both isolated Expo web builds returned HTTP 200 for plain and accented
spelling, yielded identical ordered seller IDs, and rendered the same
synthetic seller.

| Typing to visible seller | Current | Indexed trial |
| --- | ---: | ---: |
| Timed samples | 6 | 6 |
| Median | 513 ms | 481 ms |
| Slowest | 572 ms | 544 ms |

The 32 ms median difference is not a rollout or load-test result: the
two builds were run sequentially, the catalog was tiny (three profiles
remained after cleanup), and both paths include typing debounce, network,
and the existing literal/bio lookup. A larger disposable benchmark
remains the evidence for potential selective lookup gains.

Verified cleanup: removed both disposable accounts and the test profile,
removed the trial RPC and index, retained `pg_trgm` and the active staging
lookup. Production and native iPhone behavior were not tested or changed.
