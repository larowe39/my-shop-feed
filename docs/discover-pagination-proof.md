# Discover pagination and scrolling rehearsal

The fixture supplies 121 synthetic rows, including one hidden photo. It first
refuses the read, retries the same first page, then confirms precisely one
continuation request. The continuation must retain the exact timestamp and the
last visible page-key UUID, so photos posted at the same time are not skipped.
The ordinary Discover mode waits for the actual response rather than the
loading button disappearing. The photo wall verifies a three-column layout,
no visible copy in the grid, the search bar moving up with scrolling, and
the last photo becoming available after continuation.

```sh
PENCHANT_SMOKE_ACCOUNT_GATE=1 PENCHANT_SMOKE_PAGED_DISCOVER=1 \
  node --test scripts/test-iphone-beta-web.mjs
PENCHANT_SMOKE_ACCOUNT_GATE=1 PENCHANT_SMOKE_PAGED_DISCOVER=1 \
  PENCHANT_SMOKE_PAGED_DISCOVER_WALL=1 \
  node --test scripts/test-iphone-beta-web.mjs
```

This checks synthetic data and browser scroll position, not finger scrolling
on a physical iPhone, an infinitely large catalog, or a hosted rollout.
