# PENCHANT pilot handoff

For the designated iPhone retest and the later photo-first evidence,
use the [current iPhone check](phone-pilot-current-evidence.md).
The checks below document earlier buyer and catalog candidates; their
price and shop labels are not the latest photo-first composer.

**Ready to rehearse offline. The newer candidate is not yet verified on an iPhone.**
This is an Expo Go buyer pilot, not a signed build, TestFlight release, or deployment.

| Evidence | What it covers |
| --- | --- |
| [Physical iPhone run: `e6e7938`](https://github.com/larowe39/my-shop-feed/commit/e6e7938758f7fd045e125b406fa4bb36748b18ec) | A staging buyer signed in, saved a synthetic listing, reopened the app and found it, removed and restored it, and opened its test store link. |
| [Feed candidate: `1ea3a06`](https://github.com/larowe39/my-shop-feed/commit/1ea3a06ea8a8539c205e92a4fe6aabe419130e4c) | Synthetic browser checks cover the Feed's single store action, long prices, catalog-only sellers, and store launch retry and deduplication. Exact source verification passed on offline iOS and Android exports. |
| [Draft and history candidate: `840624d`](https://github.com/larowe39/my-shop-feed/commit/840624de9b304f696183bf3a53d8fccfab465afe) | Seller draft reload and discard, plus Recently Viewed confirmation and cleanup retry, passed isolated browser checks. Exact changed application sources were verified in offline iOS and Android exports. |

The current candidate has not been run on an iPhone. The offline build and
synthetic browser evidence say nothing about current hosted Staging access
or Apple signing.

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

## Optional compact Feed check

Only after an iPhone pass is approved, use a known synthetic listing and
test destination, never a live merchant or checkout.

1. With larger text enabled, scroll to the card. Confirm the full price and
   title are readable, Like and Save remain separate, and a single **Shop
   now** action shows the expected destination.
2. Double-tap Shop now. Record whether just one browser destination opens,
   whether its URL matches exactly, and whether you can return to the Feed.
3. If the approved catalog contains a synthetic listing with no seller
   account, verify the brand is readable without a dead profile button.
   If either fixture is unavailable, record that check as Not run.

To rehearse locally, run
`node scripts/pilot-regressions.mjs --suite shortListing --suite storeDestination --suite feedOptions`.
The failure/retry sequence is synthetic and does not require changing a phone
or opening a third-party store.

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

For a broader local triage pass, use
`node scripts/pilot-regressions.mjs --group sellerStudio --keep-going`.
Independent fixtures still run after an assertion fails, and the command
exits nonzero if anything fails. A signal, test-process launch failure, or Git
revision change stops the run. Without the option, the normal first-failure
behavior is unchanged.

## Optional Following and Feed recovery check

[Following and recovery candidate `7dc6f9a`](https://github.com/larowe39/my-shop-feed/commit/7dc6f9a6d9b15e76246b91143842b71b6e6fd929)
was checked in local fixtures. This does not verify current hosted Staging
access or a physical phone.

1. Signed out, open Following, then **Browse all products**. Back should
   return to Following without a sign-in. With a keyboard in a browser,
   focus should return to the control that opened the catalog.
2. With an approved disposable account that follows nobody, try **Find
   sellers** and **Explore Categories**. Back should keep Following
   selected. A browser keyboard user should return to the original control.
3. Rehearse failures only in the local fixture below. Following retry
   should make one request while pending; the catalog-wide error should
   have a usable Retry target, not a fake product or an empty-feed message.

```sh
node scripts/pilot-regressions.mjs --suite followingDiscovery --suite followingRecovery --suite feedRecovery --suite catalogRace
```

## Optional signed-out Search continuation

The fixture mimics a staging-only catalog permission denial without making
a network request to Supabase. Do not change hosted permissions to run it.

1. Open Search signed out and type a synthetic term. For a staging-only
   permission denial, product and brand results should offer **Sign in**,
   not **Retry product search**. A regular catalog outage still offers Retry.
2. Sign in with the isolated account. Search opens with a fresh input and
   can display products. The return link carries only the Search
   destination, not a guest search term or filter.
3. Repeat with a synthetic account that requires setup. Complete the
   scripted picks and verify Search returns without an automatic save.
   This does not confirm behavior on a physical iPhone or hosted Staging.

```sh
node scripts/pilot-regressions.mjs --group searchContinuation
```

## Optional signed-out Categories check

[Categories candidate `c1b6bc2`](https://github.com/larowe39/my-shop-feed/commit/c1b6bc20425f11bbcae106b779ec8c4bdfebcf11)
passed the local browser checks below. This is separate from the earlier
iPhone buyer pass. No signed-in writes are needed.

1. Open Categories at a narrow width or with larger system text. Check
   that names and descriptions are readable and that **View All** is
   reachable. Wider layouts keep two columns.
2. Type `jéwelry`, open Accessories, and go Back. The typed query should
   still be there. The browser test also checks that a keyboard user
   returns to the tile they opened.
3. If a department has no synthetic listings, choose **Browse all products**
   and go Back. It should return to the same department. A catalog outage
   should show Retry, not the empty-department message. Do not simulate an
   outage against hosted Staging.

```sh
node scripts/pilot-regressions.mjs --suite departmentReturn --suite browseRecovery --suite browsePriceOrder --suite searchBrowseReturn
```

## Optional store sharing recovery check

On a synthetic listing with a valid store URL, open **Share store link**.
While the system share UI is open, the action reads **Sharing…** and cannot
start again. Canceling does not show an error or copy confirmation.

With browser sharing unavailable, a successful clipboard write confirms
**Store link copied**. If browser sharing and clipboard access are both
unavailable, Tab from the share button to **Store link to copy**. The
read-only field contains the same complete validated URL. This does not
open the store or save the product. A listing without a valid URL never
offers either sharing action. Rehearse against the offline fixture only.

```sh
node scripts/pilot-regressions.mjs --suite storeShare --suite storeDestination --suite shortListing
```

## Optional missing-price check

The fixture contains a blank price alongside conventionally priced
listings. Search and seller grids, Feed, details, and related listings
should label the blank **Price not listed** instead of implying zero or
leaving the value ambiguous. Keyboard and screen reader users should get
the same description as sighted shoppers. An existing store link stays
available; sorting still puts unknown prices after comparable prices in
either direction. Use only the local fixtures.

```sh
node scripts/pilot-regressions.mjs --suite listingPrice --suite shortListing --suite sellerPriceOrder --suite searchPriceOrder
```

## Optional unavailable listing and retry check

Use the isolated browser fixture below. Do not cause a hosted outage or
change a live listing to create a missing-link case.

1. Open the available fixture's direct product URL while the synthetic
   catalog read is failing. The page should distinguish the outage from
   an unavailable listing. Use **Retry listing**. While that request is
   pending, expect **Retrying listing…**, with Back still available and
   no second Retry action.
2. Restore the synthetic catalog response. The same listing URL should
   load the listing without automatically saving it.
3. In a fresh tab, open the missing fixture link at a narrow viewport.
   **Product unavailable** should offer **Search products**, not Retry.
   Activate Search by keyboard and verify the search field and another
   fixture listing are available. No listing or bookmark writes are needed.
4. Separately, verify that a signed-out staging-style fixture configured
   to require authentication still offers **Sign in**, not the unavailable
   state. This is not a hosted or physical-device confirmation.

```sh
node scripts/pilot-regressions.mjs --suite listingRecovery --suite listingPrice --suite stagingGuestListing
```

## Optional Saved filters and Undo check

[Saved candidate `a97334f`](https://github.com/larowe39/my-shop-feed/commit/a97334fbfce9245702cba870b7dc2c2b52f2e1c5)
has an isolated rehearsal. Do not remove real bookmarks to run this check.

1. With two synthetic bookmarks in different categories, select a category
   and remove its last result. The active category should show no matches
   rather than switching to the other category. **Undo** should put the
   item back in the selected category.
2. In the one-bookmark fixture, remove the last item with a filter active.
   **Clear saved filters** should return to the unfiltered empty screen,
   with **Browse Feed** still available. Browser keyboard focus returns to
   the Saved heading. Undo remains available.
3. **Recently saved** orders by bookmark time, not listing age. Price sort
   should keep the active filters. A pending remove or Undo should report
   progress without claiming that the write was confirmed.

```sh
node scripts/pilot-regressions.mjs --suite savedActions --suite savedOrder --suite savedEmpty --suite savedCatalogRecovery
```

## Optional seller profile recovery check

[Seller profile candidate `66573ba`](https://github.com/larowe39/my-shop-feed/commit/66573bad1d9b1cbf0e49e44b9e89fd5135c150b9).
These local fixtures use synthetic sellers, listings, and accounts. They
do not require or change hosted Staging. Do not simulate count failures
against a hosted project.

1. Open a seller with listings. If one count fails, it stays unknown
   rather than becoming zero. **Retry counts** should fetch only the
   missing count. The seller and active listing filter stay in place.
   On a browser, keyboard focus returns to the count on successful retry.
2. Compare a narrow and regular viewport. On narrow screens the stats
   stack; follower and following controls remain easy to tap. Open each
   directory and go Back to the same control. For a separately approved
   iPhone pass, repeat with larger text and check VoiceOver.
3. Choose a price sort and search for a term with no matches.
   **Clear listing filter** restores the sorted listings, not the default
   order. On a browser, keyboard focus returns to the listing search.
4. Open the missing seller fixture on a short screen. **Go to Search**
   and Back remain available, but **Retry seller** is reserved for a
   temporary failure.
5. In the signed-in browser fixture, open a seller, open one listing and
   go Back. The same visit should not send another seller-open event.
   A fresh, visible visit can count once; a blocked seller does not count.

```sh
node scripts/pilot-regressions.mjs --suite sellerLoadRecovery --suite sellerFollowersReturn --suite sellerPriceOrder --suite sellerScrollReturn --suite sellerImpressions
```

## Optional draft and history checks

Use only a disposable account and a synthetic listing if a device pass has
been separately approved. Alternatively, use the isolated browser checks
below, which need no Expo login or hosted staging data.

- **Upload:** Begin a listing with synthetic text. Select **Discard this local
  draft**, then **Keep this draft**; the text should remain. Open the prompt
  again, confirm **Discard draft**, and verify the form resets without
  publishing. This is not a check of photo storage or permissions.
- **Browser only:** With an unfinished upload, try reloading and dismiss
  the browser's warning. The draft should remain. A clean form should not
  warn. Browser support depends on prior interaction and the platform;
  this is not persistence after closing the tab or the mobile app.
- **Recently Viewed:** Enable history only in a disposable account, view a
  synthetic listing, and open **Clear history**. **Keep history** should
  preserve it. Confirming the clear should empty the local list without
  switching off recording. Leave the test account with its prior setting.

[Upload candidate](https://github.com/larowe39/my-shop-feed/commit/5c821e80ced4ce3fac6405a82da1b6bcdd674a70).
To rehearse locally:

```sh
node scripts/pilot-regressions.mjs --suite uploadValidation --suite sellerPublish --suite viewingHistory --suite historyRecovery
```

## Optional listing edit recovery check

[Verified edit candidate `193c0e8`](https://github.com/larowe39/my-shop-feed/commit/193c0e8f98b4d589204d3b67ee8490e5544d4cfe).
Use the isolated fixture below for conflict or outage rehearsal. Do not
cause a conflict or an outage on hosted Staging. Use only synthetic
listings and a disposable account if a device pass is separately approved.

1. From an owned listing, begin an edit and select **Back**. The discard
   prompt should make **Keep editing** the first keyboard choice. Escape
   on desktop should return to the editor, keep the draft, and restore
   keyboard focus. Only **Discard changes** should leave without saving.
2. In the conflict fixture, type a title and an unrelated brand edit
   while the stored title is changed separately. If the refresh fails,
   the editor retains both entries and offers **Retry listing refresh**.
   Save and conflict choices stay unavailable until refresh succeeds.
3. After retry, compare the latest and unsaved title. Select **Use latest
   values** and verify only the title changes. The brand edit remains
   unsaved. Neither the refresh nor the conflict choice submits a write.

```sh
node scripts/pilot-regressions.mjs --suite sellerEdit --suite studio
```

## Optional Upload photo-picker recovery check

[Photo-picker candidate `80ec47c`](https://github.com/larowe39/my-shop-feed/commit/80ec47caab3a407a0acfc2f664999149c69fcd85).
Use a synthetic draft and a sample image. Do not upload or publish to hosted
Staging during this check.

1. Type a draft title, open Photo Library, and cancel. The title remains
   and a missing-photo validation message still applies. Select a sample
   photo, then cancel from **Change product photo**. The original stays.
2. Try an unsupported replacement. It should show usable formats without
   clearing the existing photo. Picking, canceling, and selecting a new
   preview should not send any writes. Close or discard the draft when done.
3. On a separately approved test device, deny Camera and try Photo Library
   instead. If the OS will no longer prompt for that permission, the notice
   should offer **Open app settings**, without leaving the draft by itself.
   Restore the device’s original permission preference after the test.
   This last step needs a device; the browser does not simulate iOS or
   Android permission dialogs.

```sh
node scripts/pilot-regressions.mjs --suite uploadValidation --suite sellerPublish --suite studio
```

## Optional catalog suggestion rehearsal

[Catalog review candidate `5082643`](https://github.com/larowe39/my-shop-feed/commit/5082643ea9de95c80b007fe8aafa17186cfe2414).
Use the isolated seller fixture to try a medium-confidence catalog suggestion
without writing to hosted Staging.

1. Publish the synthetic draft. The catalog suggestion should show the
   product name and offer three actions. No photo upload or listing write
   occurs until choosing one of the publishing actions.
2. Choose **Back to draft**, then repeat and switch tabs before deciding.
   The photo and text should remain. Return to Upload and start again;
   nothing should publish or reopen its review on its own.
3. Choose **Publish with this match**. Extra presses must not create a
   duplicate listing. A confirmed catalog link should say it was saved.
   If the server creates the listing but does not return the catalog link,
   the app says the listing was saved without it. **Publish without a
   match** should send no association.

```sh
node scripts/pilot-regressions.mjs --suite sellerPublish --suite studio --suite uploadValidation
```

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
