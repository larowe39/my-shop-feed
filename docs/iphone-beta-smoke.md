# PENCHANT iPhone beta smoke test

Use a non-production Supabase project with the repository migrations applied, a verified email/password test account, and at least one visible test product with a real HTTP(S) store link. Use a gitignored `.env.local` for its public project URL and publishable/anon key; never put a service role key in a client build. The checks below do not require access to production.

## Build and run

1. Install dependencies with `npm ci` and run `npm run lint` and `npx tsc --noEmit`.
2. From a Mac with an iOS simulator configured, run `npm run ios`. On a physical iPhone, use Expo Go compatible with the repository’s Expo SDK and open the QR code from `npx expo start` on the same network. For an installable beta independent of the development server, prepare a signed build with the account owner separately.
3. Run `node --test scripts/test-store-link.mjs` for the shared store-link parser. `npx expo export --platform ios` checks Metro bundling, not sign-in, Safari, or native UI behavior.
   For candidate verification, run
   `node scripts/check-native-pilot.mjs SOURCE_PATH [SOURCE_PATH...]`
   with the changed application source paths. Quote paths that contain
   shell punctuation. For example:
   `node scripts/check-native-pilot.mjs "app/(tabs)/search.tsx" lib/searchRanking.ts`.
   This keeps each iOS and Android export separate from other checkouts and
   uses only fixture configuration. It checks exact sources in both bundles,
   then removes its temporary bundles and maps. This is not a device test.

## Automated web smoke test (no Supabase account needed)

From the repository root, run:

```sh
npm ci
npx playwright-core install chromium --only-shell
npm run beta:smoke:web
```

If Chromium is already installed, set `PENCHANT_CHROMIUM_PATH` to its executable
instead of downloading Playwright’s build. The test exports the real Expo web
entry point with a temporary loopback Supabase URL, signs in with a fake account,
saves a fixture product, reloads Profile → Saved, follows its store link, and
cancels then submits a product report. The fixture checks one report insert
with the signed-in fixture user ID and a separate analytics event with only
the reason, not the report details. It also blocks and unblocks another seller,
checks listing visibility across the app and after reload, retries a failed
block-list read, and confirms an existing save returns after unblocking.
The fixture verifies authenticated writes and rejects unexpected API endpoints.
The browser blocks non-loopback HTTP requests and unexpected WebSockets.
The export ignores `.env` files and does not contact production. This is a
Chromium integration check; it does not test native session storage, Safari,
physical-device behavior, backend moderation, or release signing.

## Search and category regression checks

```sh
node --test scripts/test-category-matching.mjs scripts/test-search-ranking.mjs
PENCHANT_SMOKE_SEARCH_BROWSE=1 npm run beta:smoke:web
```

The search run uses isolated sample listings and local stand-ins for category
photos. It checks case and spacing, product ranking, brand and seller results,
no-results and clear behavior, result-type filters and returning to All,
category discovery by keyword, and combined
brand and text filters. It also checks that named departments do not match
partial words (for example, "car" in "carpet"), and that View All includes
uncategorized listings. Latin accents fold in product search, and a one-edit
fallback can recover common typos when no product matches every query word
literally. This is not fuzzy seller discovery: seller candidates still come
from a literal backend filter, and a matching name must first be returned by
that filter.

## Small-screen listing regression

```sh
PENCHANT_SMOKE_LISTING_MOBILE=1 npm run beta:smoke:web
```

Uses mocked listings and a 320 × 320 viewport. Checks that Save scrolls into
view, a listing opened from Search goes back to Search, and a listing link
opened directly (even if unavailable) can return to the feed. This does not substitute for testing on a physical iPhone.

## Acceptance on iPhone

- Sign in with the test account. Verify the app lands on the Home feed (finish onboarding first if prompted). Force quit and reopen; the existing sign-in should restore. Sign out, reopen, and confirm it remains signed out.
- Browse the For You feed, open a fixture product, and navigate back. Confirm returning to the feed still works after opening the store.
- Save the fixture in the feed or detail view and find it in **Profile → Saved**. Relaunch and check it remains saved. Remove it and check it disappears from Saved.
- Open the fixture’s store from both the feed and detail screen. Verify the destination, including any query parameters. A bare domain starts with HTTPS; a missing or non-web URL does not offer an active store link.
- Report another seller’s fixture product. Cancel a draft and reopen to check it clears. Submit with a reason and verify the confirmation.
- Repeat against the exact build you plan to hand to testers. Record iOS version, build/commit, and failures. An export alone is not an installed or distributed beta.

On the tab-icon candidate, check Feed, Categories, Search, Upload, and
Profile on the iPhone. Each should have a recognizable symbol and its
original text label, with no triangle placeholders. The selected tab
should remain clear as you move between sections.

`node scripts/pilot-regressions.mjs --suite phoneTabSymbols` checks the labels,
symbols, selected state, keyboard access and tap areas in a narrow local
browser. This does not verify native font rendering on a physical iPhone.

### Separate next-device rehearsal candidate

This candidate does not replace a previously pinned physical retest. If it
is selected for a later run, compare the full assigned Git revision using
the optional launcher guard and check the phone's Staging badge before
recording observations. First check the five labeled tab destinations,
then complete one approved synthetic upload and verify the confirmed post.
If the upload fails, keep the draft and use the read-only Stage triage;
do not change preview, replacement, or deletion flags.

For isolated local evidence, run the `deviceRehearsalGate` browser group
and `node --test scripts/test-ios-staging-pilot.mjs`. Neither command
verifies Expo sign-in, phone connectivity, or an actual upload.

Category cards are a way to browse photos, even when a decorative cover
cannot load. In `--suite categoryCoverFallback`, the browser keeps one
category label and tap target usable with a synthetic cover failure,
shows a healthy cover on another category, and follows the failed
cover's category by keyboard without any outside request.

A Feed photo retry re-reads only the currently visible public photo. It
keeps the same post and does not alter Save, Like, or the source link.
Changing the post, photo URL, or review state retires the old retry.
Covered and private images keep their existing disclosure and access paths.
`--suite photoRetry` rehearses failed and recovered public loading in the
local browser; this does not verify the cache on a physical iPhone.

`--suite discoveryPhotoRecovery` joins the Category cover failure and
Feed photo fallback into one local browser journey. The category opens
without an image, and a deliberate Feed retry recovers the same photo
without saving, liking, following, or opening an external link. Both image
replies are synthetic; no third-party service is needed.
