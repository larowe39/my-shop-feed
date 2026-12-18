# PENCHANT iPhone beta smoke test

Use a non-production Supabase project with the repository migrations applied, a verified email/password test account, and at least one visible test product with a real HTTP(S) store link. Use a gitignored `.env.local` for its public project URL and publishable/anon key; never put a service role key in a client build. The checks below do not require access to production.

## Build and run

1. Install dependencies with `npm ci` and run `npm run lint` and `npx tsc --noEmit`.
2. From a Mac with an iOS simulator configured, run `npm run ios`. On a physical iPhone, use Expo Go compatible with the repository’s Expo SDK and open the QR code from `npx expo start` on the same network. For an installable beta independent of the development server, prepare a signed build with the account owner separately.
3. Run `node --test scripts/test-store-link.mjs` for the shared store-link parser. `npx expo export --platform ios` checks Metro bundling, not sign-in, Safari, or native UI behavior.

## Acceptance on iPhone

- Sign in with the test account. Verify the app lands on the Home feed (finish onboarding first if prompted). Force quit and reopen; the existing sign-in should restore. Sign out, reopen, and confirm it remains signed out.
- Browse the For You feed, open a fixture product, and navigate back. Confirm returning to the feed still works after opening the store.
- Save the fixture in the feed or detail view and find it in **Profile → Saved**. Relaunch and check it remains saved. Remove it and check it disappears from Saved.
- Open the fixture’s store from both the feed and detail screen. Verify the destination, including any query parameters. A bare domain starts with HTTPS; a missing or non-web URL does not offer an active store link.
- Repeat against the exact build you plan to hand to testers. Record iOS version, build/commit, and failures. An export alone is not an installed or distributed beta.
