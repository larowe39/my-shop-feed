# FOR YOU V2 — Taste Graph-Aware Feed Ranking (PR #36)

FOR YOU V2 makes the persisted Taste Graph (PR #34) the **primary preference
model** of the FOR YOU feed, while preserving the useful V1 signals
(quality, freshness, followed sellers, direct engagement, diversity) and the
unchanged V1 ranker as a safe fallback.

## Architecture

```
service-side Taste Graph rebuild (scripts/taste-graph-rebuild.js, PR #34)
        ↓  (manual/operator-run today — no automatic materialization)
public.user_taste_affinities + public.taste_entities
        ↓  (RLS: own affinity rows only; entities authenticated read-only)
client batched loader (lib/tasteAffinities.ts, 2 queries per load)
        ↓
resolved O(1) affinity lookup (Map "entity_type:entity_key" → entry)
        ↓
pure FOR YOU V2 ranker (lib/forYouV2.ts, injected nowMs)
        ↓
deterministic diversity/exploration interleaver (same module)
        ↓
Feed UI (app/(tabs)/index.tsx), Search EXPLORE (app/(tabs)/search.tsx)
```

- **No server-side ranking** in this PR.
- **No affinity writes from the client** — no client write policies exist on
  either taste table; the loader is read-only and statically write-free.
- **No background rebuild infrastructure** in this PR (scope boundary; see
  "Freshness" below).

## Affinity loader (lib/tasteAffinities.ts)

Exactly **two batched queries** per load, implemented as
`tasteAffinityStore` in `hooks/ProductsContext.tsx`:

1. `user_taste_affinities.select("taste_entity_id, recent_score, long_term_score, positive_signal_count, negative_signal_count, last_interaction_at, updated_at").eq("user_id", userId)` — RLS restricts to the caller's own rows.
2. `taste_entities.select("id, entity_type, entity_key, display_name").in("id", ids)` — ONE batched query for **all** referenced entity ids.

There are **no per-affinity entity queries**; the store interface
(`fetchUserAffinities` / `fetchTasteEntities(ids)`) makes N+1 structurally
impossible, and the offline suite asserts the single batched call.

`buildTasteAffinityLookup` (pure) resolves rows into
`Map<"entity_type:normalized entity_key", entry>` using the **same**
`normalizeEntityKey` from `lib/tasteSignals.ts` that the rebuild path used —
normalization semantics are never duplicated. Rows with missing/duplicate
entity records are skipped safely; non-finite scores coerce to 0.

Loading is **best effort**: any failure resolves to `null` and the feed
falls back to V1. It is race-safe across auth changes (request-id guard in
`ProductsContext`), signed-out safe (state cleared), and empty-snapshot
safe. Exposed via `ProductsContext` as `affinityLookup` +
`affinitySnapshotAt` (latest persisted `updated_at` — metadata only).

## Scoring formula

Per candidate product:

```
score = 1.0                                  base
      + quality  (≤ 0.10, shared with V1: photo presence only)
      + recency  (≤ 0.25, 14-day linear decay vs INJECTED nowMs; invalid date → 0.05)
      + taste    (bounded, see below)
      + 0.30 if product.user_id ∈ followingIds
      + 0.08 if liked or saved
      − 0.15 if product.user_id === currentUserId
      + hash("product.id") × 0.08            deterministic tie jitter
```

Optional brand, price, and destination URL do not add a base quality boost.
Brand can still be a genuine taste and diversity signal. This does not change
photo moderation or event weights, including how existing outbound attempts are
handled in the Taste Graph. The policy requires no database migration.


Exploration is NOT an additive bonus in the score; it is a structural
interleaving pass (see "Diversity + exploration").

### Temporal blend

```
blended = 0.65 × recent_score + 0.35 × long_term_score
```

### Saturation

Raw affinity magnitudes are **never** added to the feed score directly.
Magnitude is transformed by a monotonic, sign-preserving saturating function:

```
saturate(x) = sign(x) × (1 − exp(−|x| / k)),   k = 4
```

| x | saturate(x) |
|---|---|
| 0 | 0 |
| 2 | 0.393 |
| 4 | 0.632 |
| 8 | 0.865 |
| 10 | 0.918 |
| →∞ | → 1 (finite ceiling) |

k = 4 matches current signal magnitudes (single onboarding select = 4,
strong categories ≈ 8–10): 0→2 matters substantially, 2→4 still matters,
8→10 matters much less. Negative affinity stays **bounded negative**
(mirrored saturation into (−1, 0]) and can never become positive relevance.

### Dimension contributions

Each dimension contributes `saturate(blend) × weight`, individually bounded:

| dimension | key source | weight (cap) |
|---|---|---|
| product | `product.id` | 1.0 |
| canonical_product | `product.catalog_product_id` (if present) | 0.9 (excess only — see below) |
| brand | `product.brand` | 0.6 |
| category | combined raw+curated (below) | 0.7 |
| seller | `product.user_id` | 0.4 |

**Product/canonical identity de-duplication:** direct product evidence wins
when its sign conflicts with the canonical signal. When signs agree, only
the canonical magnitude beyond the direct signal is added, with its
original sign. When the product has no direct signal, the canonical
preference or aversion generalizes at its full weight:

```
canonicalExcess = signsConflict ? 0 : sign(canonicalSat) × max(0, |canonicalSat| − |productSat|)
identityTaste = 1.0 × productSat + 0.9 × canonicalExcess
```

An identical signed signal is never counted twice. An unseen sibling with
negative canonical evidence is ranked lower rather than treated as neutral.

Total taste contribution is bounded by the sum of weights (**≤ 3.6**) even
when every dimension matches. Exact/canonical identity are the strongest
individual matches; brand/category provide generalization to unseen
products; seller is deliberately moderate so seller taste cannot dominate
product taste.

## Category namespace bridge

The Taste Graph legitimately contains two category namespaces:

- **A. raw product categories** (`hoodies`, `sneakers`) from organic signals
- **B. curated discovery categories** (`fashion`, `shoes`, `electronics`)
  from onboarding selections

For each candidate, the ranker collects **both**:

1. the affinity of the product's normalized raw category;
2. the affinity of every visible curated discovery category the product
   matches via the existing `matchProductCategory` semantics
   (`constants/categories.ts`) over `CURATED_DISCOVERY_CATEGORY_SLUGS`.

Keys are de-duplicated (raw `"shoes"` and curated `"shoes"` are the same
normalized key), then combined **without naive double counting**:

```
combined = strongest + 0.25 × (sum of additional distinct signals), clamped to [-1, 1]
```

The signal with the largest absolute strength is primary, so a weak positive
department match does not mask a stronger category aversion. Equal opposing
signals give priority to the aversion. Other distinct evidence contributes a
smaller signed amount. Entity keys are NOT rewritten and no migration is involved.

## Self-seller protection

Handled entirely inside the ranker; the graph is never mutated or filtered:

- when `product.user_id === currentUserId`, the **seller-affinity
  contribution is ignored** for that candidate;
- the explicit **own-item penalty (−0.15)** is retained.

A user's interactions with their own listings can never cause self-seller
affinity to reinforce their own products.

## Retained V1 signals

Quality (≤0.20), recency (≤0.25), followed-seller bonus (+0.30), direct
liked/saved engagement (+0.08), own-item penalty (−0.15), deterministic tie
jitter (≤0.08), and the greedy diversity interleaver are all preserved.

V1's per-render category affinity (`computeUserCategoryAffinity`) is
**deliberately dropped** in V2: Taste Graph category relevance is the
primary category preference model, and keeping both would double-count the
same preference. Likes/saves remain as direct engagement context (+0.08).

## Diversity + exploration

**Normal greedy diversity** runs within a catalog-scaled candidate window:

```
window = max(10, min(40, ceil(productCount × 0.10)))
```

(100 → 10, 200 → 20, 300 → 30, 400+ → 40). Within the window, the same
anti-clustering penalties as V1 apply: same category as previous −0.50 / 2
back −0.22; same seller **or** brand as previous −0.60 / 2 back −0.25.

**Structural exploration slots** replace the old additive hash bonus (which
was functionally inert: a bounded additive bonus can never overcome a ~0.6
taste gap, and the prefixed djb2 hash clustered on structured keys). Every
8th output position (0-based positions 8, 16, 24, …) is an exploration
opportunity. At an exploration slot:

1. eligible = remaining candidates with a nonempty category and no negative
   combined identity, category, brand, or seller signal. Ineligible products
   remain available to ordinary ranking; this is not a visibility filter;
2. recent window = the last 7 output cards; primary candidates = eligible
   whose category is ABSENT from that window (unseen, weak, and
   moderate-but-underrepresented categories all qualify);
3. among them pick the highest `exploreScore` — a taste-independent base
   (quality + freshness + follow/engagement + own-item penalty) — with total
   score as the deterministic tiebreak, so the strongest Taste categories do
   NOT automatically win the slot and junk is never picked merely for an
   unseen category;
4. if no candidate qualifies, fall back to the normal greedy pick.

Exploration is deterministic (identical inputs + identical `nowMs` →
identical output), never duplicates a product, never uses `Math.random()`,
and never reshuffles on render.

Complexity: scoring is O(N × C) where C is the small curated-category count;
interleaving is O(N × window) with window ≤ 40, plus a bounded O(N) scan per
exploration slot — linear/bounded for current PENCHANT catalog sizes.

## Recency

Same 14-day linear decay as V1 (`max(0, 1 − ageHours/336) × 0.25`), but
computed against the **injected `nowMs`** — the pure ranker never calls
`Date.now()`. Missing/invalid `created_at` yields the deterministic 0.05
fallback.

## Stale-snapshot contract

The freshness queue foundation exists, but there is **no automatic/background
worker active yet**. Until the worker is deployed, FOR YOU V2 remains
stale-tolerant:

- no affinities → V1 fallback (`hasUsableTasteAffinities` is false);
- affinity load failure → V1 fallback;
- persisted affinities are used **even if not perfectly current** — the
  ranker never applies a freshness cutoff;
- new `user_events` are NOT treated as already-reflected in the graph;
- `affinitySnapshotAt` exposes snapshot freshness metadata for observability;
- the client never writes affinities.

The new queue is derived work state; `user_events` remains the source of
truth, and full replay remains the correctness model. Queue generations and
leases prevent stale workers from publishing, but the migration is not yet
deployed and no worker/schedule is active. `pg_cron` and `pg_net` remain
disabled. Product deletion/context invalidation and unrecoverable historical
best-effort event gaps remain known limitations.

## Integration

- FOR YOU and Search EXPLORE both use `rankDiscoveryFeed` from
  `lib/discoveryFeed.ts`. The shared entry point selects V2 when a usable
  affinity lookup exists, otherwise V1. Both receive the current viewer
  and one sampled time for the entire ranking pass. Search EXPLORE takes
  the first six results; typed search matches are unchanged.
- The affinity lookup is shared through ProductsContext, without duplicate
  queries. FOLLOWING mode, impressions, navigation, and writes are unchanged.

## Tuning parameters

All in `lib/forYouV2.ts`: `TASTE_BLEND_RECENT/LONG_TERM` (0.65/0.35),
`AFFINITY_SATURATION_K` (4), `DIMENSION_WEIGHTS`
(1.0/0.9/0.6/0.7/0.4), `CATEGORY_SECONDARY_FACTOR` (0.25),
`FOLLOWED_SELLER_BONUS` (0.30), `ENGAGEMENT_BONUS` (0.08),
`OWN_ITEM_PENALTY` (−0.15), `TIE_JITTER_WEIGHT` (0.08),
`EXPLORATION_INTERVAL` (8), `EXPLORATION_RECENT_WINDOW` (7),
`DIVERSITY_WINDOW_MIN/RATIO/MAX` (10 / 0.10 / 40),
`CATEGORY_SECONDARY_FACTOR` (0.25), diversity penalties,
`CANONICAL_EXCESS_FACTOR` (1.0).

## What PR #36 deliberately does NOT implement

- Server-side ranking / ranking RPC.
- Automatic or background Taste Graph rebuilds (cron, webhooks, queues,
  DB triggers on `user_events`).
- Incremental affinity updates from the client.
- Any migration (the existing RLS/schema are sufficient).
- Explainability UI (entity evidence counts are loaded but not displayed).
- Changes to PR #33 catalog apply work, moderation, or event tracking.
- Additive per-product exploration bonuses (rejected: a bounded additive
  bonus can never overcome a strong taste gap; exploration is structural).

## Tests

`npm run taste:for-you-test` — deterministic offline suite
(`scripts/test-for-you-v2.js`) covering blending, saturation (including
production-shaped magnitudes), all five dimensions, the category bridge,
self-seller protection, retained V1 signals, diversity, exploration,
fallback/safety contracts, loader batching/mapping/error handling, input
immutability, and V1 regression. Preserved: `npm run taste:test`,
`npm run taste:onboarding-test`.
