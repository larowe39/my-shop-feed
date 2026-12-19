# First iPhone buyer pilot

Use the [staging-only Expo Go setup](iphone-expo-go-pilot.md). Run this
checklist on a real iPhone with a disposable staging buyer and a visible
synthetic listing. A browser pass or an iOS bundle export does not count as
a device pass. Do not use production accounts, authentic buyer data, or a
public photo bucket to make a check pass.

## Record the run

- Date, iPhone model, iOS version, Expo Go version:
- Candidate commit (`git rev-parse --short HEAD`):
- Synthetic listing label or fixture ID (no credentials):
- Account type: existing buyer / required-onboarding buyer

Mark each check **Pass**, **Fail**, or **Not run**, and record the first
unexpected visible result. Do not include passwords, tokens, or account
identifiers.

## First signed-in device run

On December 18, 2026, the SDK 58 candidate
[`e6e7938`](https://github.com/larowe39/my-shop-feed/commit/e6e7938758f7fd045e125b406fa4bb36748b18ec)
opened on a physical iPhone through Expo Go. A disposable staging buyer
signed in, found and saved the synthetic listing, confirmed it was still
under Saved after a restart, removed and restored it once, and opened the
fixture store link. Exact iOS and Expo Go versions were not recorded.

Guest browsing and the return-after-sign-in path were not verified on the
phone. Neither was private listing photo preview or replacement. Those and
any newer candidate require separate device verification.

## Buyer checks

- [ ] Cold launch opens the staging app in Expo Go and renders the Feed.
- [ ] As a guest, find the fixture in Search and tap Save on its listing.
  Sign in, complete onboarding if prompted, and return to the same listing.
  It must still be unsaved until you explicitly tap Save.
- [ ] Tap Save, open Profile → Saved, and find the fixture. Quit and reopen
  the app; verify the session and the saved item both survive.
- [ ] Remove the fixture from Saved, then Undo. Confirm it reappears once.
- [ ] With two staging fixtures of different prices saved, check that the
  newest bookmark appears first by default. Switch between both price
  orders. Check that the current Saved search or category stays selected.
- [ ] Compare one fixture’s price in Feed, Search, and its listing. A
  dollar price should match in all three places without a repeated symbol.
- [ ] Open a seller from Search and check Back returns to Search. If testing
  the seller sign-in path, confirm it returns to the seller without following
  automatically.
- [ ] Scroll a listing on your phone and confirm the store, Like, and Save
  buttons can be reached. Use Open Link only on the synthetic store URL.
- [ ] Optional: turn on Recently Viewed, open the fixture, confirm it appears,
  then turn off and clear the history. It starts off.

If anything fails, record the last successful step and the text on screen.
Pause that check rather than widening staging permissions, changing the
backend URL, or moving to production. Seller HEIC and private-photo behavior
are separate checks.

## Optional profile and reporting checks

- [ ] Open Edit Profile. Save a test bio, close with Done, and reopen;
  the saved bio should be present.
- [ ] On a synthetic listing set aside for moderation testing, open Report.
  Tap the optional details field and confirm the form can scroll and you can
  still reach Cancel and Submit with the keyboard open. Cancel unless the
  staging fixture is explicitly intended to receive an actual test report.

For recovery checks on a network you control: with a returned listing open,
turn off Wi-Fi/data before tapping Like or Save. The control should restore
its prior state and show retry text if the request fails. Reconnect before
retrying, and verify the final state rather than relying on the button’s
first animation. This is optional; do not change any hosted settings. If a
read is unavailable, the affected action should be disabled until Retry
likes and saves confirms it. When the other action is still available, it
should not also be disabled. A selective outage need not be induced on a
real device; the isolated `reactionReadGuard` and `followStatusGuard`
browser suites supply it without hosted changes.

For a disposable seller profile, select a synthetic avatar from Photos.
Back out without saving and reopen Edit Profile; the old avatar should
still be there. Then select the synthetic image again, choose Save Changes,
and reopen the profile to verify the saved avatar. Note the input image
format. This is separate from listing-photo and HEIC verification.

From Upload Product while signed out, choose Sign In. With the disposable
staging seller, confirm you return to a blank Upload Product form (after
onboarding if prompted). Nothing should publish unless you explicitly
submit a valid draft.

If you test the signed-out Recently Viewed entry point, use the fixture
account and confirm sign-in returns to Recently Viewed. History should be
off until you intentionally turn it on.
