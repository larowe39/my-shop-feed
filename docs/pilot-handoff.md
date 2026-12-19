# PENCHANT pilot handoff

**Ready to rehearse offline. The newer candidate is not yet verified on an iPhone.**
This is an Expo Go buyer pilot, not a signed build, TestFlight release, or deployment.

| Evidence | What it covers |
| --- | --- |
| [Physical iPhone run: `e6e7938`](https://github.com/larowe39/my-shop-feed/commit/e6e7938758f7fd045e125b406fa4bb36748b18ec) | A staging buyer signed in, saved a synthetic listing, reopened the app and found it, removed and restored it, and opened its test store link. |
| [Newer application code: `d7f40a4`](https://github.com/larowe39/my-shop-feed/commit/d7f40a4d2a713243e17e0ece7a6eed0e4095b2f6) | Synthetic browser fixtures exercise buyer browsing, Save and Likes read recovery, and Recently Viewed. Offline iOS and Android exports check bundling only. |

The newer application revision is 91 commits ahead of the phone-tested
revision, with no divergence. The reviewed diff includes application,
documentation, and fixture changes. It contains no changes to dependency
manifests or lockfile, Expo/EAS configuration, native projects, workflow
files, or the Supabase directory. This is not a statement about the
current condition of hosted Staging.

## Next device pass, only when explicitly approved

1. Use the [Staging-only Expo Go runbook](iphone-expo-go-pilot.md). Record
   the exact commit. Use an approved disposable buyer and a visible
   synthetic listing with a known test store URL. Leave private photo
   preview, replacement, and deletion off. Do not use this pass to confirm
   private-photo visibility.
2. Repeat the known-good path first: sign in, save the fixture, restart,
   find it in Saved, remove it, then Undo once. Confirm it appears only once.
3. Search for the fixture, select Products, open the listing, and go Back.
   Verify the query and selected result type remain. Check the listing's
   price and open only the expected synthetic store URL.
4. If guest sign-in is in scope, open the same fixture signed out and
   choose Save. After sign-in and any required onboarding, verify return to
   that listing without a save until the buyer taps Save explicitly.
5. Record Pass, Fail, or Not run in the
   [buyer acceptance worksheet](iphone-buyer-acceptance.md).
   If access or test data is missing, stop and record the first blocker.
   Don't widen permissions, switch to production, or turn on photo preview
   to get a pass.

## Optional profile editor check

Run only if the next device pass is explicitly approved and the disposable
account's profile is in scope. These checks passed in the isolated browser
fixture at [`6ec7e64`](https://github.com/larowe39/my-shop-feed/commit/6ec7e6492fb9b75157fa9147ce89d78691864712);
they have not been confirmed on an iPhone.

1. Open Edit Profile with the disposable account. Clear Display Name and tap
   Save Changes. Verify the empty-name message appears and the input receives
   focus. Do not save an actual profile or select a personal photo.
2. Type a temporary bio without saving, then tap Back. Verify Keep editing
   restores the draft. Tap Back again, choose Discard changes, and reopen the
   editor. Verify the persisted bio did not change.
3. If a known synthetic broken image URL is available, paste it without saving.
   Expect initials and a preview error. Clear the draft URL or discard the
   draft before leaving. Skip this check if the test URL is unavailable.

For the isolated browser equivalent, run
`node scripts/pilot-regressions.mjs --suite core`.

## Offline rerun

Run these from the checkout containing this handoff.

```sh
node scripts/pilot-regressions.mjs --group buyerLibrary --plan
node scripts/pilot-regressions.mjs --group buyerLibrary
node scripts/pilot-regressions.mjs --group discoveryNavigation
```

The browser runner uses local synthetic services and does not verify an
Expo login, a physical phone, hosted Staging, or Apple signing. For
lower-level steps, see the [combined candidate notes](quiet-build-candidate.md).
