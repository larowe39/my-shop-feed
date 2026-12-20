# First iPhone buyer pilot

Use the [staging-only Expo Go setup](iphone-expo-go-pilot.md). Run this
checklist on a real iPhone with a disposable staging buyer and a visible
synthetic listing. A browser pass or an iOS bundle export does not count as
a device pass. Do not use production accounts, authentic buyer data, or a
public photo bucket to make a check pass.

## Record the run

- Date, iPhone model, iOS version, Expo Go version:
- Candidate commit: use the launcher's `PENCHANT pilot source:` line, or
  `git rev-parse --short HEAD` if using an older launcher. If the line says
  local changes or unverified state, do not label the pass as an exact
  revision. Paste this line only, not a QR address, setup key, or login.
- Synthetic listing label or fixture ID (no credentials):
- Account type: existing buyer / required-onboarding buyer

Mark each check **Pass**, **Fail**, or **Not run**, and record the first
unexpected visible result. Do not include passwords, tokens, or account
identifiers.

## New-account fixture prerequisite

Before testing a buyer who must complete first-time setup, confirm the
approved Staging catalog offers at least **five distinct, visible synthetic
listings with usable product photos**. The checked-in completion routine
requires five selected products. A browser fixture that accepts a sparse
set is not evidence that the hosted routine does. If approved fixtures are
insufficient, record that prerequisite rather than widening permissions or
treating a single-listing sign-in as a new-account device pass.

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
- [ ] If Staging blocks a guest from opening an approved fixture’s direct
  listing link, use Sign in on that screen. Confirm it opens the same fixture
  without saving it. A catalog outage should show Retry listing instead.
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
- [ ] If the approved fixture catalog has at least two listings with
  different prices, search for them and choose Products. Check Relevance
  first, then both price orders. With a multi-word term, confirm cheaper
  partial matches are separate and never displace a full match. Open a
  listing and go Back; the search and
  selected order should remain. On a matching category or brand page,
  verify both orders there too. Unknown prices stay last; no purchase is
  needed to verify sorting. If the category has more than one approved test
  brand, switch brands, then clear the search field. Check that the selected
  brand stays active until you choose All brands or clear all filters.
- [ ] On a listing, tap its brand name. Check that the brand page matches
  and Back returns to the same listing.
- [ ] In a brand with multiple test listings, search by product name after
  picking a price order. Open a match and go Back. Search and sort should
  remain selected. Try a term with no matches and clear it; the same price
  order should apply to the full brand again.
- [ ] In Search, use VoiceOver to check that the selected result type is
  announced and a category can be opened. Try using and removing one recent
  search, then clearing the rest. Submit a sample term like Café Décor and
  verify its spelling survives submit and reuse. Search for its accent-free
  equivalent and verify there is one entry, not two. On web, using or
  deleting a focused history button should return focus to the search field.
  Check that recent searches disappear on sign-out.
- [ ] With disposable fixtures only, open a product from Search, then open its
  seller and block it. On web, Back should focus the unavailable listing's Back
  button; Back again should focus the Search field, keep the term and filter,
  and hide the blocked listing. From Profile, open Manage block and return
  once with the block still present; focus should return to that row.
  Reopen, unblock, and return again; focus should move to Recently Viewed.
  Confirm Search restores the product and its selected price order. Repeat
  with Search products instead of the unavailable listing’s Back button;
  it should reuse the same Search rather than opening a fresh one. If a seller
  from Search is no longer available, Go to Search should keep the Sellers
  filter and search text. For a direct unavailable link with no prior Search,
  either shortcut should still open Search.
- [ ] Open a seller from Search and check Back returns to Search. If testing
  the seller sign-in path, confirm it returns to the seller without following
  automatically.
- [ ] Try a larger iPhone text size. Check the store, Like, and Save controls
  on Feed and the listing screen, and the listing’s Back button. Text and
  buttons should not be clipped. Use Open Link only on the synthetic store URL.
  With VoiceOver on, confirm Open Link and Share store link identify
  the same store shown below the buttons.
- [ ] With VoiceOver on, move to the fixture’s title on Feed and to its card
  in Search. Each should announce the title and the visible price. A fixture
  with no price should not announce a made-up price. If related listings are
  shown, check that their displayed prices are announced too. An unpriced
  recommendation should not be announced as free.
- [ ] Tap Share store link on the fixture. Confirm the native share sheet
  offers the test URL, then dismiss it without sending anything. The app
  should stay on the same listing.
- [ ] Optional: turn on Recently Viewed and use Browse Feed from the empty
  screen. Open the fixture and confirm it appears; then turn off and clear.
  History should be off before this check.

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

On a separately approved synthetic seller listing, open Edit, change the
title without saving, and try the iPhone edge swipe. The editor should not
leave. Tap the in-app Back button and choose Keep editing; confirm the draft
is still present. Then choose Discard changes and confirm the original title
on the listing. Do not submit the test draft. This is separate from the
browser Back check and does not require changing any hosted flags.

If you test the signed-out Recently Viewed entry point, use the fixture
account and confirm sign-in returns to Recently Viewed. History should be
off until you intentionally turn it on.

A slow blocked-creator check must fail closed. The app gives the complete
check one five-second window. If any page stalls or contains invalid
results, posts from other creators stay hidden and **Retry block check**
appears. Retrying reads again without changing who is blocked. A late
reply from the earlier request must not unhide a creator. The loopback
browser fixture exercises the delayed reply and retry; it does not use an
actual account or phone.

One local buyer rehearsal combines an unavailable Feed, a private report,
and a delayed blocked-creator list. Recovering the photo catalog alone
does not let the app show other creators while their visibility is still
unknown. After the block check recovers, a permitted post opens normally;
the blocked post stays hidden. The rehearsal does not create any Save,
Follow, block change, or outbound click, and it uses synthetic data only.

If a Block or Unblock reply times out, do not resend the change
automatically. Retry the block check to see the current state. Even if
the first check is too early to see a new Block, that creator's posts
stay hidden in the current viewing session until the change is confirmed.
A definite rejection is shown separately from an unknown outcome.

If a guest in the deliberate Staging pilot selects Following before
signing in, the feed's sign-in prompt returns them to Following. The
default For You route is unchanged. Returning or reloading does not
automatically follow a creator, save a photo, or open a store.

Run the combined isolated buyer safety rehearsal with
`node scripts/pilot-regressions.mjs --group buyerRecoverySafety --keep-going`.
It covers the private feed-outage report, a stalled block list, an
uncertain block change, guest sign-in paths and the core viewer flow with
synthetic fixtures. It is not permission to run against a hosted project
or to delete an account; all write assertions are against disposable
fixture data.

### Creator profile when follower counts stall

A verified creator profile and its photos do not wait for optional
follower/following counts. A stalled count is unknown, not zero; the
other count can still appear. Keep the post filter and visible photos
usable through the timeout. **Retry counts** fetches only missing counts,
does not reload posts or write a follow, and returns keyboard focus to
the recovered count after success.

Rehearse this with `node scripts/pilot-regressions.mjs --suite creatorCountDeadline`.
The fixture delays one count, confirms posts stay browsable, and checks
that a late reply cannot replace a successful retry. This is local
browser evidence, not a hosted or physical iPhone result.

A held creator profile or photo query instead affects the primary read.
After its deadline the page offers **Retry creator** without showing an
unverified grid or fetching optional counts. The local
`creatorProfileDeadline` suite recovers a verified photo on retry and then
checks that the old reply cannot replace it. Leaving or changing viewers
cancels the retired request.

If the Ledger is enabled, a signed-in viewer may choose **Report creator
page problem privately** from the recoverable creator error. The form
starts blank in the fixed Creator section; it does not attach the creator
ID, photo ID, raw path, or error text. Guests cannot submit, and normal
empty or missing profiles do not get this shortcut. Check it offline with
`--suite creatorPrivateReadFeedback`. The operator's count-only report
groups explicitly reported creator page stalls without echoing the text.

Profile setup uses a generic Creator label rather than copying a name or
avatar from the sign-in account. An empty editor starts blank, and creators
choose the public name explicitly. Existing profile details are retained.
The user can type a nickname. A blank name sends no save, and the public
page shows only the saved name and bio, not the sign-in email. The
`creatorDisplayNameChoice` browser case checks this with an isolated
fixture. Existing public names are not changed or cleared.

On the joined discovery and identity candidate, the local
`discoveryIdentityGate` checks photo browsing with decorative and Feed
image failures, an explicitly chosen creator name, and the full pilot
rehearsal. It does not create a real profile, send an external link
request, or start a real iPhone session.
