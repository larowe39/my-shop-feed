# Disposable prototype: seller search index

This is a local comparison, not a staging migration. The current seller
RPC and the app are unchanged. The prototype adds a distinct authenticated
RPC, an expression GIN index using PostgreSQL's
[trigram extension](https://www.postgresql.org/docs/current/pgtrgm.html),
and no new profile columns. The SQL refuses to load without an explicit
local-disposable session flag; the provided runners create an in-memory
database and have no network or database URL.

```sh
PENCHANT_TEST_SELLER_INDEX=1 node --test scripts/test-staging-accent-seller-search.mjs
node scripts/benchmark-staging-seller-search.mjs --compare-index
```

The index filters candidates with an escaped literal substring. The
original literal predicate and exact/prefix/substring ranking still run
on candidates. The RPC keeps existing row visibility and viewer blocks.
If a query lacks three consecutive simple letters or digits, it uses the
existing scan so the results stay consistent. Guests still cannot use it.

The equivalence tests cover accent variants, literal wildcard characters,
exact ordering and caps, blocked and RLS-hidden sellers, and guest denial.
The benchmark also compares the full ordered rows for every timed pair.

## Observed p90, database only

Each number is from the same disposable PostgreSQL/PGlite catalog, with
12 timed samples per variant and query, alternated after warmup. The
baseline and indexed function were queried as the same signed-in viewer.

| Synthetic sellers | Query | Baseline | Prototype |
| ---: | --- | ---: | ---: |
| 10,000 | Exact accented name | 50.5 ms | 2.6 ms |
| 10,000 | Narrow substring | 60.8 ms | 3.4 ms |
| 10,000 | Broad two letters | 99.4 ms | 123.1 ms |
| 10,000 | No match | 44.1 ms | 3.1 ms |
| 100,000 | Exact accented name | 337.6 ms | 8.5 ms |
| 100,000 | Narrow substring | 334.2 ms | 9.1 ms |
| 100,000 | Broad two letters | 702.3 ms | 692.7 ms |
| 100,000 | No match | 309.9 ms | 3.3 ms |

At 100,000 profiles, the equivalent inner plan showed a sequential scan
for the baseline and a bitmap scan using the trigram index for the
selective prototype query. The broad two-letter path is intentionally
unindexed; variation there is not evidence of a speedup.

## What it does not improve yet

This benchmark excludes the app's typing pause, network, and the legacy
name/bio lookup it still waits for. Two-letter queries keep the scan and
should not be expected to speed up. A deployment decision needs actual
authenticated query plans and end-to-end timings in a controlled staging
trial, including broad terms, user visibility rules, and write/index
maintenance costs. Do not weaken visibility or install this prototype
as-is on a shared database.
