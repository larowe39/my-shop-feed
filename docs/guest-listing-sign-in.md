# Guest listing sign-in

When a signed-out shopper taps Like or Save on the feed or listing, route to
sign-in with only the listing UUID. Successful sign-in returns to that listing
without automatically liking or saving it. A shopper can make that choice
after sign-in. Required onboarding still takes precedence; after completing it
the shopper returns to the same listing. Normal visibility checks still apply. This is app navigation only; no new
backend access, payment, or visibility is granted.

A missing or malformed listing parameter falls back to normal sign-in and the
home screen, never an external URL. Failed sign-in stays on the form with an
inline error and keeps the listing target.

Verification:

```sh
node --test scripts/test-listing-sign-in-return.mjs
PENCHANT_SMOKE_GUEST_LISTING_RETURN=1 npm run beta:smoke:web
PENCHANT_SMOKE_GUEST_ONBOARDING_RETURN=1 npm run beta:smoke:web
```

The real Expo web test uses an isolated fixture backend. It covers starting
from the feed and listing detail, one failed and one successful sign-in,
returning to the same listing, and requiring another explicit Save tap.

The onboarding variant verifies the return target survives a reload during
required onboarding. Nothing is saved until the shopper taps Save after returning.
