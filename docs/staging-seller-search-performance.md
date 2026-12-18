# PENCHANT seller search: growth benchmark

Measured December 18, 2026, against the same SQL used for the staging
accent-aware seller lookup. No staging or production data was loaded or
changed. Run locally with the repository dependencies installed:

```sh
node scripts/benchmark-staging-seller-search.mjs
```

The runner uses PostgreSQL 19 via in-memory PGlite, one authenticated
connection, synthetic sellers, existing profile visibility and block
policies, one warmup per query, and 12 interleaved timed samples per query
and catalog size. It checks that the blocked fixture never returns and
that output remains capped at 20. `--quick` is available for a smaller run.
Catalog setup isn't timed.

## Observed p90 latency (milliseconds)

| Synthetic sellers | Exact name | Narrow substring | Broad two letters | No match |
| ---: | ---: | ---: | ---: | ---: |
| 1,000 | 7 | 7 | 16 | 8 |
| 10,000 | 36 | 39 | 82 | 38 |
| 50,000 | 176 | 182 | 449 | 195 |
| 100,000 | 392 | 435 | 927 | 393 |

These are comparative database-call timings on a disposable machine, not
hosted latency, throughput, or production capacity. They exclude the
app's 350 ms typing pause, network time, concurrent buyers, and the
legacy lookup that Search runs in parallel. Even a miss gets slower,
because the name is normalized and searched across visible profiles.
The equivalent inner query's authenticated plan uses a sequential scan
of profiles; the 20-result limit is after filtering and sorting.

## Recommendation

Keep this implementation for the small staging preview. Before a large
rollout, benchmark an index on the accent-folded name expression with
escaped literal matching. PostgreSQL's [trigram documentation](https://www.postgresql.org/docs/current/pgtrgm.html)
explains support for index-backed substring searches and the limitation
when a pattern has no extractable trigrams. A small disposable plan
probe found index use for a selective longer term, but not for two
letters. Keep current two-letter behavior until a separate fallback is
agreed, and rerun with actual authenticated visibility rules and mixed
queries; permissive test plans cannot establish production index use.
