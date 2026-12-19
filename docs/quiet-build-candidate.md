# Combined PENCHANT pilot candidate

For the candidate comparison and shortest approved device retest, see the
[pilot handoff](pilot-handoff.md).

This branch brings the SDK 58 iPhone candidate together with small-screen
listing fixes, result-type filters in Search, and search, category filters,
quick removal and undo in Profile → Saved. Guest sign-in still returns to
the same listing after onboarding without performing a save automatically.

This candidate also combines catalog-outage recovery on Feed, Search,
listing details, Saved, and the category and brand pages. An empty Saved
collection can return to Feed, and direct brand, category, and seller links
have a sensible Back destination. In-app Back still returns to the previous
screen. The sign-in form shows missing fields before making a request, and
a failed store link offers a visible retry.

Start a physical iPhone test with the [staging-only pilot instructions](iphone-expo-go-pilot.md).
Product details can also show up to three visible items that share a category,
department, or brand. Recommendations use already-loaded listings; blocked
sellers and listings marked hidden or blurred do not appear here.

On the device, also check that:

- A listing opened from Search goes back to Search.
- Search can narrow one query to Products, Sellers, Brands, or Categories.
  Clearing it returns to Explore and resets the result filter.
- Saved can find a saved item; Remove changes only the save, and Undo brings
  that item back without creating an additional save.

## Checks that do not require hosted staging

Run these from the repository root after installing the dependencies. The
browser runs use a loopback fixture backend, not the real staging project:

```sh
npm run lint
npx tsc --noEmit
node --test scripts/test-saved-collection.mjs scripts/test-ios-staging-pilot.mjs scripts/test-listing-sign-in-return.mjs scripts/test-search-ranking.mjs scripts/test-related-listings.mjs
npm run beta:smoke:web
PENCHANT_SMOKE_SAVED_ACTIONS=1 npm run beta:smoke:web
PENCHANT_SMOKE_SEARCH_BROWSE=1 npm run beta:smoke:web
PENCHANT_SMOKE_SEARCH_RECOVERY=1 npm run beta:smoke:web
PENCHANT_SMOKE_FEED_RECOVERY=1 npm run beta:smoke:web
PENCHANT_SMOKE_SAVED_RECOVERY=1 npm run beta:smoke:web
PENCHANT_SMOKE_SAVED_EMPTY=1 npm run beta:smoke:web
PENCHANT_SMOKE_BROWSE_RECOVERY=1 npm run beta:smoke:web
PENCHANT_SMOKE_GUEST_ONBOARDING_RETURN=1 npm run beta:smoke:web
PENCHANT_SMOKE_BRAND_ENCODING=1 npm run beta:smoke:web
PENCHANT_SMOKE_SEARCH_FOLLOW=1 npm run beta:smoke:web
PENCHANT_SMOKE_PASSWORD_VISIBILITY=1 npm run beta:smoke:web
PENCHANT_SMOKE_SIGN_IN_REQUIRED=1 npm run beta:smoke:web
PENCHANT_SMOKE_LISTING_MOBILE=1 npm run beta:smoke:web
PENCHANT_SMOKE_BROWSE_BACK=1 npm run beta:smoke:web
PENCHANT_SMOKE_LISTING_RECOVERY=1 npm run beta:smoke:web
PENCHANT_SMOKE_STORE_RETRY=1 npm run beta:smoke:web
```

These runs and an iOS bundle export are not a real iPhone test. This
candidate does not deploy anything or turn on hosted private-photo preview.

## Optional Recently Viewed

Profile → Recently Viewed is off by default. An opted-in account keeps up to
12 visible listing IDs on that device, latest first. Opening a listing does not
send a new history request to the server. Other accounts and signed-out viewers
never see the saved list. Blocking hides previously viewed listings from that
seller. The user can clear the history or turn the feature off and clear it. Confirmed account deletion also attempts
to remove this device’s local history for that account. An empty enabled
history can return to Feed. An unavailable catalog still offers Retry
products instead of showing an empty collection.

```sh
node --test scripts/test-recently-viewed.mjs
PENCHANT_SMOKE_RECENTLY_VIEWED=1 npm run beta:smoke:web
```

## Recent searches on shared devices

Search history belongs to the signed-in account. On mobile it stays in the
device’s secure local store; on web it stays in memory for that browser tab.
Guest searches do not appear in recent searches. The old shared history key
is not read or assigned to an account.

```sh
node --test scripts/test-recent-search-store.mjs
PENCHANT_SMOKE_SEARCH_PRIVACY=1 npm run beta:smoke:web
```

## Candidate discovery and account checks

Search reuses a prepared index of the current visible listings while the
buyer types; a new visibility snapshot replaces the old index. Seller
Follow explains a failed request and can be retried from Search. Signing in
from a seller page returns to that seller, including after required
onboarding, without automatically following.

```sh
node --test scripts/test-search-ranking.mjs scripts/test-seller-sign-in-return.mjs
PENCHANT_SMOKE_SELLER_RETURN=1 PENCHANT_SMOKE_GUEST_ONBOARDING_RETURN=1 npm run beta:smoke:web
```

## Profile edit recovery

The editor does not let an unavailable profile load turn into an empty
overwrite form. Retry loads the stored fields. A failed save keeps the
draft, and a confirmed save can be closed with Done. The full loopback
browser smoke checks the load failure, retry, canceled and invalid edits,
repeated submit taps, a rejected save, and reopening after confirmation.
## Report recovery on small screens

The report reasons and optional details scroll without moving Cancel and
Submit off the screen. A failed request leaves the draft intact. Repeated
taps while submitting create just one request, and a report already sent for
the same reason is acknowledged without a second analytics event. The full
loopback browser smoke covers failure, retry, cancellation and the duplicate
response at a 320 × 455 viewport. Native keyboard behavior still needs a
physical device check.

## Following feed recovery

If followed sellers cannot load, Following shows Retry Following instead
of claiming you follow nobody. For You still works. The full loopback
browser smoke verifies that retry restores followed sellers’ listings
without reloading the catalog or making another follow request.

## Seller page recovery

A failed seller read offers an inline retry without leaving the page.
Unavailable follower counts show a placeholder rather than zero and no
longer hide the seller’s listings. A failed follow shows feedback on the
page. The full isolated browser smoke checks those paths.

## Category overview recovery

Curated category buttons remain usable during an outage. Category counts
stay hidden until listing visibility is known and can be retried without
clearing the category filter. The browse-recovery browser check covers this
overview plus the category and brand detail screens.

## Like and save feedback

A rejected Like or Save restores the prior button state and shows an
inline message next to the listing controls. The same button can be used
again. The full isolated browser smoke verifies the Feed Save and listing
Like paths against a failed request followed by a successful retry.

## Reactions after sign-out

Likes, saves, and pending controls belong to the current viewer. A save
request that finishes after sign-out cannot update the next viewer’s
controls or fetch the previous viewer’s reactions.

```sh
PENCHANT_SMOKE_REACTION_OWNERSHIP=1 npm run beta:smoke:web
```

## Avatar links

Seller avatars render only from full HTTP(S) image URLs. Invalid stored
values fall back to initials or the normal placeholder. A newly entered
invalid link shows a validation message before any save, while editing
unrelated fields does not silently rewrite the previously stored link.
`node --test scripts/test-avatar-image-url.mjs` checks the URL rules.

## Report form keyboard access

On web, arrow keys select a reason within the report form; Tab moves to
optional details instead of stopping on every reason. The form keeps the
chosen reason and text after a failed request. Confirmation moves focus to
Done, which returns focus to the original Report or More options button.
Run `node scripts/pilot-regressions.mjs --suite reportKeyboard` against mocks.

## Report drafts after sign-out

A report draft closes when its viewer or listing changes. A report response
arriving after sign-out cannot reopen or populate another session’s report,
and its analytics cannot be attributed to a different viewer. Verify with
`PENCHANT_SMOKE_REPORT_OWNERSHIP=1 npm run beta:smoke:web`.

## Feed listing options

The Feed’s More options button opens the listing details and lets signed-in
buyers report another seller’s listing without leaving the Feed. This uses
the same draft, retry, and confirmation flow as listing details. On web,
Tab reaches the inline options; Escape and canceling a report return focus
to the same listing’s More options button. The isolated `feedOptions` suite
verifies focus, guest access, and that opening or canceling sends nothing.

## Feed keyboard return from a listing

Opening a listing with a focused Feed card control and going Back restores
focus to that control without scrolling the list. If the listing was
opened from its inline options, focus goes back to More options. The
Feed impression check guards against counting that card twice.

## Search keyboard return from a result

On web, Back from a listing restores focus to the original Search result
without changing the search text, product filter, or price sort. Browse
positions are not changed by the focus restore. The isolated
`searchPriceOrder` fixture verifies the keyboard round trip.

## Category and Brand keyboard return from a result

Back from a listing returns keyboard focus to the original Category or
Brand product card. The selected brand filter, in-brand search and price
sort stay in place. Run `node scripts/pilot-regressions.mjs --suite
browsePriceOrder` to exercise both routes and existing outage recovery.

## Saved and Recently Viewed keyboard return from a listing

Back restores the focused listing card in Saved or Recently Viewed.
Saved keeps the current search, category and price sort, and history
still uses the existing device-only opt-in. The `savedOrder` and
`viewingHistory` fixtures exercise both round trips.

## Profile, Saved and history smoke checks

`node scripts/pilot-regressions.mjs --group profileLibrary` checks Profile
actions at narrow widths, the return through setup, Profile detail retry,
Saved removal and read recovery, and local Recently Viewed cleanup. The
runner replaces backend configuration with isolated browser fixtures.
Add `--plan` to list checks without running them.

## Recovering from a local history cleanup error

If clearing or turning off Recently Viewed fails partway through, the
screen checks what this device actually saved, hides invalidated history,
and offers to retry the unfinished cleanup even if no items remain visible.
`node scripts/pilot-regressions.mjs --suite historyRecovery` covers both
partial failures using browser storage fixtures.

## Saved keyboard removal and Undo

On web, successfully removing a saved item moves focus to Undo if the
viewer is still focused on that action. Successful Undo moves focus to
its confirmation. Failed actions remain retryable without removing the
control or saving again. Run `node scripts/pilot-regressions.mjs --suite
savedActions` against mocks.

## Profile controls on small screens

Profile actions wrap instead of squeezing labels at narrow widths. Edit
Profile and Public Store are named buttons, and common actions have at
least a 44-point target. The isolated `profileControls` suite checks layout,
tab order, and keyboard navigation without making account changes.

## Profile sign-in return

Signing in from Profile brings the buyer back to Profile, including after a
reload during required setup. No account change, edit or save is performed
by the return itself. Run `node scripts/pilot-regressions.mjs --suite
profileSignIn --suite profileOnboarding` against mocks.

Run `node scripts/pilot-regressions.mjs --group profileSignInContexts`
to verify Saved, Search, reaction and seller draft scenarios that enter
through Profile. Each fixture verifies its landing before navigating on.

## Profile details recovery

Saved stays usable if display name, photo or bio cannot be refreshed. The
Profile retry refreshes only those details and does not reset the Saved query
or refetch listings. A failed refresh keeps the last confirmed details.
Run `node scripts/pilot-regressions.mjs --suite profileRetry` against mocks.

## Profile photo drafts

Choosing an avatar previews it locally; no storage write occurs until Save
Changes. An upload failure keeps the photo and text edits. If the upload
succeeds but saving the profile fails, retry uses the already uploaded photo.
The browser uses one generated PNG fixture; the iPhone photo picker still
needs a physical device check.

## Unconfirmed listing publishes

After a confirmed save, View my listings opens the seller’s own catalog
without depending on where the listing ranks in Feed. It does not imply
the listing cleared moderation or is currently visible to buyers.

An explicit write rejection still permits retry. A transport interruption
after submitting the insert is different: Publish pauses for that draft and
links the seller to their own listings to check first. The local draft
remains available to discard or explicitly unlock for another attempt.
Discarding opens a confirmation first. Keep this draft leaves publishing
paused and preserves the text and photo. Confirming discard clears only
this device’s draft; it does not delete a listing that already published.
The isolated seller fixture checks that repeat taps, viewing listings,
unlocking or discarding alone never post a second listing. The prompt is
not proof the server saved or did not save the original listing.

## Listing drafts belong to the signed-in seller

The listing form opens only after sign-in. Signing out clears this device’s
unsaved listing text and selected photo instead of letting the next account
inherit a draft. The two-tab browser check signs out and back in while a
draft is still on screen and verifies there were no uploads or writes.

```sh
PENCHANT_SMOKE_LISTING_OWNERSHIP=1 npm run beta:smoke:web
```

Signing in from Upload returns to the Studio to start a fresh draft.
The fixed return destination survives required onboarding; it cannot
carry a draft, arbitrary URL, or automatic publish action.

## Seller listing edit recovery

The editor can retry a listing load instead of saying the item does not
exist during an outage. A late edit reply from a signed-out session is
ignored by the next session, even if the seller signs back into the same
account. Its old screen cannot redirect the new session or overwrite the
listing now on screen.

```sh
PENCHANT_SMOKE_SELLER_EDIT_SESSION=1 npm run beta:smoke:web
```

## Empty catalog

An empty catalog, including one with no listings visible after moderation,
shows the real empty Feed and a way into Upload Product. The app no longer
substitutes the sample hoodie as if it were a live listing. Catalog errors
still have their separate retry surface.

```sh
PENCHANT_SMOKE_EMPTY_FEED=1 npm run beta:smoke:web
```

## Overlapping catalog reloads

A delayed failure from an older catalog request no longer clears a newer
successful feed. Only the most recent reload for the current viewer can
update its catalog and profile display. Browser coverage holds one retry
open and lets a second attempt finish before releasing the old error.

```sh
PENCHANT_SMOKE_CATALOG_RACE=1 npm run beta:smoke:web
```

## Search within one seller’s listings

The seller page can narrow the currently visible listings by title, brand,
or category without contacting the server again. It retains the seller’s
overall product count and shows a separate filtered count. An empty search
has a Clear listing filter action and doesn’t mean that the seller has no
products.

## Required onboarding recovery

A product-catalog outage no longer looks like a permanently empty shelf.
Retry reloads the product picks without losing category choices. Only
currently eligible products count toward the minimum, and a completion
failure leaves the picks visible with a retry message. The existing
onboarding requirement and server completion rules are unchanged.

```sh
PENCHANT_SMOKE_ONBOARDING_RECOVERY=1 npm run beta:smoke:web
```

## Setup-status recovery

A failed setup-status lookup offers Retry setup check and Sign out. A network
failure is not treated as a missing enrollment record. Profile and progress
state are accepted only for the current signed-in viewer; a delayed result
from a previous session cannot decide what screen to show.

```sh
PENCHANT_SMOKE_ONBOARDING_STATE_RETRY=1 npm run beta:smoke:web
```

## Resume saved onboarding choices

Onboarding waits for this account’s saved choices before opening the picker.
Reopening a draft with three saved categories returns to product picks
with the already saved products selected for review. Choices that are no
longer available still do not satisfy the minimum. Finishing returns
to the original in-app destination without taking any listing action.

```sh
PENCHANT_SMOKE_ONBOARDING_RESUME=1 npm run beta:smoke:web
```

## Followers and Following recover independently

When one list cannot load, the other remains usable. The failed tab has
a retry and no misleading zero count. A successful empty response still
shows the normal empty state. The full browser rehearsal tests a seller
with one follower and an unavailable Following list, then retries it.

## Listing view measurement

Viewing the same listing keeps one timer even if a catalog refresh replaces
the listing object. The timer is scoped to the current signed-in viewer.
Guest browsing and time from a different account are not attributed to
the next viewer. The isolated browser check covers guest and signed-in
listing visits as well as leaving the screen after signing out.

```sh
PENCHANT_SMOKE_DWELL_VIEWER=1 npm run beta:smoke:web
```

## Saved list read retry

Saved distinguishes an unavailable bookmark list from a healthy empty list.
Retry reloads bookmarks without fetching Likes or the product catalog again.
A separate likes outage cannot hide a successfully loaded set of saved
items. The browser test keeps that likes outage active through the retry.

```sh
PENCHANT_SMOKE_SAVED_READ_RETRY=1 npm run beta:smoke:web
```

## Feed impressions

The Feed records an impression when a card actually enters the viewport,
not just when the list prepares it offscreen. Visibility must persist for
350 ms. The event is scoped to the signed-in viewer and deduplicated per
listing and feed mode. The browser test shows one card, then scrolls to
another to verify the two events.

```sh
PENCHANT_SMOKE_FEED_IMPRESSIONS=1 npm run beta:smoke:web
```

## Moderated photo covers

A sensitive photo is not fetched or rendered behind its cover. View
anyway explicitly reveals that photo, without opening the listing from
the Feed. A different photo requires its own reveal. Hidden photos remain
unavailable, even if the image component is handed one.

```sh
PENCHANT_SMOKE_MODERATED_PHOTO=1 npm run beta:smoke:web
```

## Feed photo retry

An image failure belongs to the exact photo that failed, not the entire
listing. Retry image rereads that photo without navigating, while a changed
photo can load normally rather than inheriting the previous failure. The
same moderation cover still applies before a sensitive photo can load.

```sh
PENCHANT_SMOKE_FEED_PHOTO_RETRY=1 npm run beta:smoke:web
```

## Consistent listing moderation

Feed, seller listings, Recently Viewed, related items, and product picks
interpret the existing moderation fields consistently. Either a hidden
status or the hidden flag keeps a listing out of shopper discovery, and a
hidden decision takes precedence over a cover. This does not change any
server policy or the staging-photo switch.

## Sign-out retry

Profile, onboarding, and setup recovery now show when sign-out fails
instead of navigating or silently assuming it succeeded. Repeated taps
while a request is pending are ignored. The isolated browser check shows
the account remains signed in after a rejected request, then signs out
normally on retry.

```sh
PENCHANT_SMOKE_SIGN_OUT_RETRY=1 npm run beta:smoke:web
```

## Repeatable pilot regressions

Preview the plan or run a group against the isolated browser fixture:

```sh
node scripts/pilot-regressions.mjs --list
node scripts/pilot-regressions.mjs --group recovery --plan
node scripts/pilot-regressions.mjs --group discovery
node scripts/pilot-regressions.mjs --group buyerBrowse
node scripts/pilot-regressions.mjs --group listingDetails
node scripts/pilot-regressions.mjs --group sellerStudio
node scripts/pilot-regressions.mjs --group feedNavigation
node scripts/pilot-regressions.mjs --group profileLibrary
node scripts/pilot-regressions.mjs --suite feedOptions
node scripts/pilot-regressions.mjs --group media
```

With no arguments it runs only the core smoke. `--suite` can select one
named check. The runner strips inherited staging/production values and
other smoke flags, keeps the optional Chromium path, and stops on the
first failure. The “mockPrivatePhoto” run still intercepts the staging
hostname entirely in the fixture. None of these checks is a physical
iPhone test.

The `buyerBrowse` group checks narrow-screen Search controls, on-device
search history and sign-out, seller discovery, price sorting and filtering
across Search, category, brand and seller pages, Saved, and Recently
Viewed in the isolated web fixture. It does not contact Staging.

The `listingDetails` group covers narrow-screen layout, price and related
listing announcements, the brand link and Back navigation, loading, retry
and simulated Staging guest sign-in, opening or sharing a synthetic store link, likes and saves when a
read fails, and retries for public photos. It does not enable private photo
preview or need a Staging login.

The `sellerStudio` group tests labeled Upload and Edit fields, keyboard
access to brand and category choices, custom-category feedback, publish
refusal and ambiguity recovery, local draft discard and cancellation,
edit refresh and unsaved changes, and the account boundary at sign-out.
It uses only synthetic listings and photos. For VoiceOver verification
on an authorized test device, submit an intentionally incomplete draft
and check that the invalid control explains what to fix; no new listing
needs to be published for that check.

The `feedNavigation` group checks the For You and Following tab keyboard
behavior, return after sign-in and onboarding, fallback and retry when
Following is down, guest Staging messaging, and keeping the same scroll
position after opening a listing without double-counting the card. It uses
the isolated browser fixture, not a real Staging account or iPhone.

A signed-out visitor who chooses Sign in from Following returns to
Following after sign-in or required onboarding. It is a fixed Feed
destination, not an external redirect, and does not follow anyone on the
buyer’s behalf. The `followingOnboarding` suite also checks a reload
during onboarding before returning to Following. Browse For You is
available from empty and unavailable Following views, including for guests.
Choosing it clears the previous Following return hint so a reload stays
in For You.

A signed-out visitor who opens Recently Viewed can sign in and return to
that screen instead of hunting through Profile afterward. The return route
does not enable history or carry history between accounts. The
`viewingHistory` pilot suite verifies that history remains off afterward
and that opt-in, persistence, blocking, and clearing still work.

## Preserve an edit while confirming its listing

Refresh listing checks the latest listing without replacing the current
unsaved edits. If that request fails, the editor keeps those fields on
screen and pauses saves and photo changes until it can confirm the listing
again. Only that editor keeps the last confirmed copy. A successful
response that no longer includes the listing closes the editor instead
of letting the seller save a stale draft.

## Keep unsaved changes on Back

The listing editor’s Back button now asks before discarding unsaved text.
Keep editing restores the same draft; Discard changes leaves the listing
untouched. A successful save still returns directly to the listing. The
draft remains scoped to the current seller and listing. Android system Back
uses the same decision while the editor is focused; an iOS swipe is
disabled while there is an unsaved edit or a write is active. Native
gestures still need a physical device check. A dirty web editor requests
the browser’s own confirmation before refresh or closing the tab when the
browser supports it. Browser Back within the app uses Keep editing or
Discard changes. Clean editors do not register a warning.

## Seller edits update just the changed fields

Untouched fields follow the latest listing shown in the editor. Save sends
only the fields the seller changed; whitespace-only differences do not
rewrite the listing. A title edit does not replace a price saved separately.
The browser fixture checks this, along with a no-change save that makes no
request.

When another session has changed a field since the listing was read, the
editor does not silently overwrite it. It refreshes the listing, keeps
the local draft, and shows the latest touched values. The seller can use
those latest values or explicitly keep the local edits before retrying.
Edits to other fields do not prevent a save. The editor validates edited
fields without requiring the seller to rewrite an untouched legacy price
or URL. A changed or cleared value still follows the current rules.

## Recently saved first

Saved follows bookmark recency instead of the listing’s publish date. A
new save appears first, including on older listings, and category filters
preserve that order. Search still prioritizes relevance, using bookmark
order for ties. Unavailable or blocked listings do not reappear through Saved. The `savedOrder` isolated browser check verifies the order,
filtering, and reload.

Saved also offers Price: low to high and Price: high to low. Unknown prices
stay at the end. Changing the order neither changes any bookmark nor resets
the active search or department filter.

## Search analytics data

Search still submits the term to the seller lookup when needed to find
matches. Analytics keeps only result counts and opened result IDs, not the
typed search terms. Recent search history retains its existing per-account,
device-local behavior. The `searchMetadata` browser suite checks the event
payloads.

## Seller lookup retry

A failed seller lookup has its own Retry seller search action. It keeps
the query and the result-type filter, and it doesn’t discard available
product, brand, or category results. A successful seller query with no
matches still shows the normal empty state.

Editing a search briefly shows an updating message instead of results or
an empty state for the old query. Clearing returns straight to Explore.

## Follow only after confirmation

Seller profiles and Search no longer offer a potentially incorrect Follow
action while the viewer’s follow status is unknown. A read outage offers
a separate retry without losing seller or product results. Guests can
still use Follow to sign in.

## Consistent listing prices

The same dollar amount now displays in Feed, Search, Saved, and listing
details. Blank prices stay blank; legacy non-dollar labels remain unchanged.
The price sort uses the same dollar amount rules.

## Independent recovery for likes and saves

Feed and listing details don’t toggle likes or saves before confirming their
state. The two reads settle independently, even if one is slow. Only the
unavailable action is disabled. Retry names and reloads only the failed
read or reads, without fetching the catalog.

A product catalog outage doesn’t stop Search from confirming who the
viewer follows. A slow account read also doesn’t hide loaded products.

## Safe areas on the iPhone

Screens use Expo Router’s existing safe-area provider without the deprecated
React Native wrapper. Tabs leave bottom insets to the tab bar; standalone
screens protect all four edges. The short-screen browser check still exercises
the store, Like, Save, and Back controls. Physical notch and home-indicator
spacing should be checked on the new candidate before calling it verified.

## Identify the staging pilot

Feed and Sign In show a Staging test build label only when compiled for
the designated staging endpoint. It does not enable any feature, change
permissions, or infer how the underlying database branch is labeled.

When Staging explicitly denies a guest product read, Feed offers Sign In
for the test account. Routine failures, signed-in denials and non-Staging
builds retain the normal Feed retry. No guest permissions are changed.

Seller lookup no longer repeats on product catalog refresh or changes in
local block visibility. Search totals wait for confirmed results rather
than reporting a catalog outage as zero product matches. Typed search terms
remain absent from analytics.

A failed public listing photo can be retried twice from the detail page
without reopening the listing. Missing images, concealed content and private
Staging photos keep their separate display and access rules.

Seller lookup starts at two characters. With one character, local product,
brand, and category matches still work. The Sellers filter explains the
minimum instead of claiming there are no matches.

On web, product grids record an impression only when at least half the
card stays in view for 350 ms while the page is visible. Rendering below
the fold does not count. Native grid impression behavior is unchanged;
Feed already has its own viewport tracking.

Search and recent-search controls have explicit screen-reader labels. Clear
uses a 44-point tap target that still fits on a narrow screen. Recent terms
remain out of the signed-out view.

Staging setup failures log only a fixed category for the profile marker and
onboarding progress reads. The login screen still retries or signs out as
before; logs never include the API message, session, or account details.

The sparse onboarding smoke check uses one available fixture listing. A
required buyer can finish with that one selection, return to the same
listing, and explicitly Save without sign-in performing any write.

Listing details identify the store host before Open Link, without displaying
URL paths or query parameters. Invalid store links remain disabled and
do not display a destination.

Seller profiles default to newest first and can sort currently visible
listings by price in either direction without clearing the listing filter.
Unpriced entries remain last. Saved and seller profiles share the same
dollar sorting rules.

A listing with a valid store destination can open the system share sheet
for that URL. The web button copies the URL when system sharing is
unavailable. No store opens, no listing data changes, and the app does not
interpret dismissal as a delivery. Native share-sheet behavior still needs
a device check.

Listing dwell counts only while the focused screen is foregrounded.
Grid impressions do not emit from background routes or apps. Native grids
still use their existing mount-based signal once focused; web grids also
require the card to be in the viewport.

Listing Back, store, share, Like, Save, Edit and Report controls allow a
44-point tap height. The short-screen browser check simulates larger action
labels and verifies five buyer controls can still scroll into view. Native
Dynamic Type still needs a physical iPhone check.

Retry image on a failed Feed photo has its own keyboard stop, separate
from opening the listing. Retrying stays on Feed; the photo still opens
the listing once it loads. Concealed photo behavior is unchanged.

Feed Like, Save, store and options controls also have their own 44-point
tap targets; the store pill can wrap below the icons on narrow screens.
The short-screen check includes Feed with larger Shop now text.

View anyway on a covered Feed photo is its own keyboard stop, not nested
in listing navigation. The title still opens the listing. The browser
checks that photo bytes are not requested before deliberate disclosure.

Covered Search, Browse, and Saved grid tiles also keep View anyway and
Open listing as separate actions. Search smoke confirms both are reachable
by keyboard and disclosure does not navigate to the listing. The reveal
button keeps a 44-point tap target, including on narrow screens.

The loopback `gridImpressions` suite confirms an in-view Search tile does
not record an impression while the tab is hidden and records it once
when visible again. Native grid measurement is unchanged.

Feed and grid listing buttons include the visible price in screen-reader
output. Web uses a description without replacing the title; native
includes the price in the button label. Unpriced listings stay unpriced.

On Feed and listing details, a loading notice stays visible after a photo
retry until the public photo loads or fails again. Listing details still stop
after two retries. Covered media requires deliberate disclosure; private
preview uses its own unchanged loading and retry behavior.

An empty signed-in Following feed offers Find sellers as a path to Search
and retains Explore Categories. This is navigation only; no seller is
followed automatically. Guests still see the sign-in prompt.

Search’s Products filter offers Relevance, Price: low to high, and Price:
high to low when prices are sortable. Unknown prices go last; other result
types stay ranked as before. Clearing search restores Relevance.

Category and brand listing grids offer the same price orders as Search.
Default preserves the original order, and category brand/query filtering
stays applied while changing order. Catalog outages still offer Retry.

Empty-grid actions and category filter reset have 44-point tap targets.
Clearing a category’s filters does not change its selected price order.

## Seller listing return and recovery

The seller page keeps Back available during the initial load, a slow
return from a listing, or a failed request. Retry waits for confirmed
seller data before showing listings again. Web keyboard focus returns
to the original listing control after a successful reload. The seller’s
search and price sort stay selected, and returning doesn’t count the
same listing impression twice in that visit.
On a short screen, Back restores the seller scroll position if the opened
listing is still available.

On the Followers and Following screen, arrow keys, Home, and End move
and select tabs on the web. Going Back after opening a follower restores
focus to that row. Retry keeps focus on a failed read and returns focus
to the selected tab after recovery. Signing out in another tab discards
the former viewer’s results, even if an older request is still pending.

Run the isolated seller navigation and recovery checks with:

```sh
node scripts/pilot-regressions.mjs --group sellerNavigation
```

Add `--plan` to list the seven checks without running them.

## Search and department navigation

Back from a seller, brand, category, or product returns focus to the
original Search result when it is still visible, without resetting the
query or result type. Back from a department or View All does the same
in Categories. Clearing a search field returns keyboard focus to that
field, including when resetting an empty result. Retrying category counts,
product search, or seller search leaves the current filter intact, keeps
focus on Retry if the outage remains, and returns focus to the search
field on recovery if the shopper hasn't moved focus. Category and
brand product grids keep their Retry controls during an outage too;
brand grids without a search field return focus to Back.

Run the nine isolated checks together with
`node scripts/pilot-regressions.mjs --group discoveryNavigation`.
Add `--plan` to list them without starting a browser.

## Saved and Recently Viewed recovery

Saved's clear-search and clear-filters buttons return keyboard focus to
the search field. Clear-search keeps the category; both actions keep the
price order. Saved and Recently Viewed keep the Retry button reachable
while checking an outage. A failed retry must not be reported as an empty
collection or change the buyer's saved products or local history.

Run the eight checks together with
`node scripts/pilot-regressions.mjs --group buyerLibrary`. Add `--plan`
to list the cases. These checks use an isolated fixture, not Staging. On
an explicitly approved iPhone pilot, use the separate
[device checklist](./iphone-buyer-acceptance.md).

## Listing validation and draft decisions

On web, Publish and Save move keyboard focus to the first field that
needs correction and keep its error associated with the control. In the
local discard confirmation after an unconfirmed publish, focus starts on
Keep this draft; cancel returns to the opener, and explicit discard
returns to Photo Library for a fresh draft. No confirmation action
retries an upload or deletes a published listing.

If a publish response is uncertain, the browser brings focus to Check my
listings only when focus is still on the publishing control or was lost
during the request. Checking never starts another attempt.

The editor uses the same normalization for Save and its unsaved-changes
warning. Equivalent price, URL, and whitespace changes do not send a
write or trigger that warning; invalid and genuinely changed edits still do.

Run `node scripts/pilot-regressions.mjs --group sellerStudio` to rehearse
the seller workflows against local fixtures. This does not demonstrate
native keyboard behavior or confirm a write in hosted Staging.

## From a listing to more products

A recognized seller category links to its curated shopping department.
The label stays informational if the category is unknown or matches more
than one department; the listing never picks an arbitrary department.
Returning from a related product, department, brand, or seller profile
restores browser keyboard focus to the link that opened it.

Related products skip catalog duplicates and reposts with the same title
and store link, ignoring common campaign tags for the comparison only.
Distinct product titles at one storefront and distinct URL variants stay
eligible. Ranking, outgoing links, and seller visibility rules are unchanged.

## First-run setup steps

Continue saves only one onboarding step at a time. If a draft save is
unavailable, the selected interests and products stay on the screen and
a warning explains that they might not survive leaving. A later
successful draft save clears that warning. Finishing setup still uses
the same explicit completion action. Reopening setup keeps eligible
saved product picks even when newer items would otherwise fill the grid.
Hidden, unavailable, or imageless products are still excluded.

The current step number stays visible. In the browser, moving forward or
back focuses the new step heading, and selection counts and toggle state
are announced. Test with the isolated onboardingResume and onboardingRetry
fixtures; this does not establish VoiceOver behavior on a real iPhone.
