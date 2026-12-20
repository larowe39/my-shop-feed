# PENCHANT workshop phone pilot: observation card

Use this card during an **authorized staging session** with the exact designated
revision. It is not a launch approval. Do not use real account details, private
photos, or production records. Keep private Ledger, preview, account deletion,
and replacement toggles in their approved states; skip a check when its switch
is off. Never mark an offline fixture or a QR scan as a successful phone run.

**Record once:** revision; device/app version; date; test account type
(returning or new); which features were authorized; what a QR scan actually
opened. Use roles like Creator A and Viewer B in notes, not account names.

| Ask for an outcome, not button instructions | Evidence to record |
| --- | --- |
| Creator A: Share a photo of something useful on the bench. | First screen reached, whether they understood Post a Photo, category chosen, confirmation, and whether the post worked without retailer, price, or brand. |
| Viewer B: Find the photo, then find the person who posted it. | Discovery starting point, wrong turns, whether the profile returned to the same context, and whether the next Follow action was understood. |
| Viewer B: Keep the photo somewhere you can find tomorrow. | Save confirmation, location of Saved, and persistence after restarting. |
| If authorized: Viewer B, privately tell us one place you got stuck. | Whether the privacy explanation was understood, submission receipt, a count in the right section, and no comments exposed to ordinary viewers. |
| Optional and separate: If one photo offers an external product link, open it only if the viewer wants that information. | Whether the destination matched what PENCHANT described. An attempt is not a verified merchant visit, sale, or billable event. |

For each row mark **unassisted**, **coached**, **blocked**, or **not tested**.
If blocked, record the first failing action, the observed message, and whether
a single retry succeeded. Keep reports aggregate and separate from raw Ledger
comments. Fix a blocker before inviting more observers. A later return is only
a return if someone actually revisits; enthusiasm at the first session does
not count. Do not turn this small pilot into an estimate of revenue.

## Offline prep on a small test machine

If Metro runs out of memory when checks overlap, finish the synthetic browser
run first. Set `PENCHANT_METRO_WORKERS=1` for the offline browser or native
check to limit worker count. The native check still exports both platforms and
compares exact sources. Neither export stands in for the authorized phone run.

## Returning visit

If the same viewer returns on another day, have a creator they followed share a
different post. Let the viewer find it without giving them navigation hints.
A newer post from a different creator belongs in discovery, but not Following
unless the viewer followed that person. Confirm the earlier Save still exists.
In the synthetic `creatorSecondVisit` check the new posts are fixture data and
reloading the browser is only a second app visit. It is not a real measurement
of repeat use or an estimate of frequency.

The stronger `creatorPublishAndReturn` check uploads different photos through
the app in two independent signed-in creator sessions. A failed upload must
preserve that creator's photo and caption for retry. The returning viewer must
see the followed creator's actual new photo and caption, preserve the prior
Save, and be able to view the other new post outside Following. All three
sessions and records are synthetic, and no hosted requests or device tests
run as part of this check.

When a newer candidate displays **Refresh Following posts**, try it without
closing the app. Check that focus stays with the control, the feed remains on
Following, and a temporary read interruption does not show an empty success
or change who is followed. An offline keyboard check does not establish
VoiceOver or touch behavior on the phone.

The combined `creatorPublishAndRefresh` check uses those exact uploads while
the viewer's Following tab is still open. The viewer refreshes by keyboard
without navigating away; a later full reload then checks the same separation.

On the later post-language candidate, **Post saved** confirms the author’s
write, not that another account can see it, and it does not promise when
review occurs. Verify visibility independently. **Where to find it** is an optional external
link; posts do not need a price, retailer, or buying action.

In the synthetic `creatorReturnSafety` case, blocking a creator after a later
visit hides both their old and new posts, not posts from another person.
Unblocking restores the prior feed and Save without changing the private
Ledger. No moderation or account decision is made for real people in this test.

The optional archived-browser `inviteGuestSave` fixture resolves an approved
shared post to the local test app, with all contacts beyond the local origin
blocked. Opening the photo is independent of sign-in; the invitee signs in
only after choosing Save, returns to the same photo, and explicitly saves it.
This is not an enabled public share domain, outside purchase, or real invite.

The separate `inviteGuestHiddenDuringSignIn` check covers a previously shared
photo that becomes hidden before the viewer finishes signing in. The app
re-checks visibility: no caption or Save is available while hidden. Making the
synthetic fixture visible again still needs an explicit Save from the viewer.

If a shared link no longer opens, **Photo unavailable** should not expose the
photo or caption. **Find another photo** offers a way back to Search without
pretending the original photo is viewable or requiring a new sign-in.

The offline `inviteGuestFindAnotherPhoto` path also tests what happens next:
the visitor uses Search, opens a different approved photo, and deliberately
saves only that replacement. The old invitation stays unavailable, and the
replacement survives reopen in Saved. Nothing is bought or shared externally.

In the photo-first Studio candidate, the opening form shows the essentials:
photo, title, optional caption and category. Brand, price and source link sit
under **More details (optional)**. Closing that section keeps entered values;
publishing reopens it if a value needs attention. Saving or discarding ends
that draft and resets the section. A normal personal photo does not need it.

Existing posts with a brand, price or link show their optional details to the
author when editing. Posts without those fields start collapsed, and any
invalid edit reopens the relevant section without discarding the draft.

Where captions are authorized, the Feed can preview an approved, visible
photo's story. A pending, covered or hidden post, or a post without a photo,
must not reveal that preview. This is the public story and never the private Ledger response.

The `shareNewCreatorPhoto` fixture copies a link for the same photo that an
author just posted and edited, not a seeded replacement. Only the synthetic
guest-readable photo is shared; a fresh browser opens the exact image and
caption without signing in, opening a retailer, or accessing author controls.
This test never opens a public host.

The offline `studioPrivateFeedback` path checks that opening Ledger from
Studio does not publish or discard the author's photo, caption or optional
details. A lost receipt is retried once and recorded as one private receipt.
Closing returns keyboard focus to Ledger and leaves the original draft in
Studio. Publishing still requires a deliberate action.

The separate `inviteGuestEmptyDiscovery` fixture also removes all currently
visible photos while an invited visitor signs in. Search says no photos are
available to that viewer, not that they chose the wrong words; it does not
show an old caption or stale destination. When the synthetic catalog has
another photo later, the visitor still chooses that photo and saves it
explicitly. No availability, real invitation or retailer visit is inferred.

If the Feed is genuinely unreachable, **Try again** stays usable after a
failed retry. A successful retry shows the selected feed without restarting
the app. The browser check distinguishes a healthy empty catalog from a
failed read and confirms keyboard focus returns to the selected feed tab.
Verify touch and VoiceOver separately on the authorized phone. A Staging
account requirement is still shown as sign-in, not disguised as an outage.

After a confirmed write, open **View your post** with the same creator to
check its photo review. A pending or unavailable review is not a failed
publish; do not post the same photo again. A covered photo stays covered for
viewers. Another account still has to open it to verify actual visibility.
The local author-review case checks these distinctions without changing the
photo moderation policy or exposing a notice to non-owners.

The later combined candidate has a local review plan. Run
`node scripts/pilot-regressions.mjs --group photoPilotWithPrivateFeedback --plan`
to list it, or remove `--plan` to run the isolated browser scenarios.
It covers first posting, return discovery, outside-free photo sharing,
unavailable invitations, private feedback, and recovering the Feed.
It does not perform a phone or hosted check.

The synthetic `creatorSavedReturn` case checks a full return visit. A
viewer can find a fresh photo from an unfollowed person in Search while
Following keeps only the followed person’s posts. An earlier Save survives
a new explicit Save, a failed Saved read, and a successful retry. Filtering
Saved, removing one photo, undoing the removal, and reopening leave the
intended collection intact. No real guest, retailer, or phone is involved.

The synthetic `viewingHistoryAccountSwitch` case signs in two people on
the same isolated browser. Each opts in separately. The second person
does not see the first person’s viewed photos, and clearing the second
person’s history does not clear the first person’s. Merely opening a photo
with history off is not recorded later. Nothing is enabled on a real device.

On web, use two open tabs signed in to the same synthetic account.
Clear **Recently Viewed** in one tab and confirm that the other tab
drops the cleared entries without reloading. Repeat with **Turn off and
clear**; the other tab should return to **Turn on history**. A photo
viewed while off must not appear after opting in again. This synchronizes
only local browser controls, not accounts across devices. Run
`node scripts/pilot-regressions.mjs --suite viewingHistoryTabClear`
to exercise the case with no live accounts or hosted writes.

A saved or previously viewed photo can become unavailable. A verified
catalog with hidden photos is not the same as an empty history or a
failed request. The local joined case also hides an actually created,
saved fixture photo and later restores visibility: the unaffected Save
stays visible, and the restored photo returns without another Save.

The synthetic `creatorViewingHistory` case posts new photos using
separate creator sessions, then uses Search and **Profile → Recently
Viewed** from a returning viewer account. An intentional Save made
before opting in remains a Save, not a retroactive view. Deliberately
opening the photo after opt-in puts it in local history. Hiding the
photo leaves unrelated history alone; clearing local history does not
remove either Save, even when the hidden photo becomes visible again.

The returning-photo review adds a Search refresh that keeps the typed
query and selected result type. A separate author’s new photo first
becomes visible through that deliberate refresh; it still does not
belong in Following. The isolated test opens that exact photo and
carries the Save through retry, undo, reopen, and visibility changes.
Run `node scripts/pilot-regressions.mjs --group returningPhotoLibrary --plan`
to list the local review without opening a real account or device.

After an unconfirmed publish, **Find this post** checks for the exact uploaded
photo under the current creator's account, without submitting the draft again.
An unavailable, unmatched or ambiguous read does not establish a result. A
matching post can be opened while the local draft is kept until deliberately
discarded. This confirms an earlier record, not another viewer's access.

For a browser fallback, use a JPEG or PNG copy if a camera-original
HEIC can’t be uploaded. The synthetic `stageBrowserHeicDraftRecovery`
case checks that a HEIC rejection writes no photo or post, changing to a
JPEG keeps the title/category/caption, and a temporary upload failure
recovers without a duplicate post. The final receipt confirms only
that the post was saved, not that another person can see its photo.
This exercises a mocked Staging origin with private preview off; real
iPhone decoding, rotation, image metadata, and permissions still need
their own authorized device checks.
The later `stagingSparsePhotoRecovery` candidate checks what happens
if the fixed five-photo Staging setup has only four eligible photos.
It should explain the prerequisite before any completion write, keep the
four selected photos, and let the viewer check again. When a fifth arrives,
the viewer still chooses it, then completes setup and deliberately saves
a photo from Search. The Save survives reopening. This isolated browser
exercise does not prove the exact pinned build on a real phone, and does
not enable setup skipping or change the hosted completion policy.

To rehearse these transitions together on synthetic data, run
`node scripts/pilot-regressions.mjs --group photoPilotFirstRunResilience --plan`.
Without `--plan`, the isolated cases exercise the five-photo recovery,
browser upload fallback, recently viewed and Saved independence,
lost publish receipts, and signed-in-only private Ledger. They do not
start an Expo tunnel or contact Supabase.

The `stagingFirstPhotoOnlyViewer` case removes every brand, price, and
product destination from the five synthetic kickoff photos in the visual
setup. A real brand stays visible when it exists; missing brand data is not
replaced by the app name. The setup summary counts photos, and a source link
is not required to find, save, or reopen a post.

An author can turn a post with optional brand, price and source-link
details back into a photo-only post. **Clear brand, price and link** affects
the edit draft, not the public post. Restore them or discard the draft if
needed, and choose **Save changes** to apply the removal without overwriting
the caption or an unrelated title edit. The independently signed-in
viewer should still find the same photo, story and existing Save.
No one needs to open a retailer to complete this workflow.

Default Brand and Category browsing keeps a photo without a price or
brand free of placeholder labels. A genuine price still appears; the
optional price sort keeps its explicit unavailable-price reading so someone
who asks for that comparison can tell why an item is unpriced. From an old
brand link, a viewer can browse to an unbranded photo and deliberately save it.

Use `node scripts/pilot-regressions.mjs --group photoFirstAuthorAndBrowse --plan`
to see the combined offline checks for creator editing, visitor discovery,
filters/sorting, and retaining the right Saved photo. A local pass does
not change the pinned phone build or authorize a public rollout.

When a Brand or Category has no matching photos, a viewer can explicitly
check that collection again without leaving it. If the read fails, the app
offers a retry rather than claiming there are no photos. A newer manual search
keeps its text and keyboard focus when the earlier read resolves. The
`collectionFreshPhotos` fixture tests this on synthetic browser data.

A signed-out viewer encountering a sign-in-only Brand or Category on
Staging should see **Sign in** instead of an outage. The return applies to the
same brand or category, not old guest search text, Saves, or source links.
Test both an existing viewer and required first-time setup locally before
assuming that handoff works on a real device.

Run `node scripts/pilot-regressions.mjs --group collectionContinuity --plan`
to view the joined local checks for empty-collection freshness, safe Staging
sign-in returns, normal failure recovery, and unaffected history.

On a photo detail, a related row can show a small public photo preview.
Images with pending or failed review, covered or private images,
and invalid URLs aren’t requested by that row. An unavailable thumbnail
leaves the text link, any real price, and keyboard Back focus intact.
Where captions are enabled, an approved related photo can show a short
public story. Protected or unreviewed captions stay out of the related row.

On detail, related community posts appear before the optional product
source. A post with no usable external link shows no source section. A
retailer handoff still happens only if the viewer explicitly opens the link.
When there is no related result but another public photo is available,
**Browse more photos** opens the full gallery without opening the retailer.

Where approved public captions are enabled, Category and Brand search
can find a photo by its caption and show the matching public excerpt.
Choosing that photo and returning keeps the search text and focus. Pending,
covered, or private photo captions are not searchable in these collections.

If the collection already has results, **Refresh photos** checks for edits
and new posts without discarding the filter. If the read fails, the page
offers a retry; only a successful check can confirm no matching photos.
Category and Brand describe members as posts and the fallback as **Browse
all photos**. Explicit price sorting still works if prices are available.

For the workshop pilot, give a creator one prompt: “Post one thing in your
setup you’d miss if you took it away. What did it improve?” Then have a
different viewer find a post inside Home using a word from the caption.
A useful run shows whether they intentionally save it and later find it.
The `workshopCategoryHandoff` browser fixture rehearses that sequence
with generated images. It is not proof of adoption or a phone run.
Use `node scripts/pilot-regressions.mjs --group workshopPhotoDiscovery`
for the local author-to-viewer, collection refresh, and detail checks, or
add `--plan` to see their order without running them.
When approved captions are enabled, a signed-in viewer can also find the
exact post by its public caption under **Profile → Saved**. A covered photo
can remain bookmarked, but its caption is not a search result. Remove and
Undo still affect only the chosen bookmark. The local `savedCaptionWorkshop`
suite rehearses that boundary across two synthetic accounts.
Opt-in **Profile → Recently Viewed** can search its visible local photos
without recording the query or adding anything to Saved. Clearing that
history leaves intentional Saves intact. The `creatorHistoryCaptionSearch`
fixture checks this with two photos and with one later withdrawn.
**Check photo availability** checks the catalog without recording a view,
clearing history or mutating any bookmark.
Run `node scripts/pilot-regressions.mjs --group savedPhotoLibrary --plan`
to see the complete offline Saved and viewing-history check in order.
After the review build is ready, omit `--plan` to run those isolated checks.
**Refresh Saved photos** checks for changes to bookmarked posts without
resetting the current query or writing a bookmark. After an outage, a
successful Retry returns to the search field rather than falsely showing an
empty collection. The `savedCaptionEditRefresh` fixture exercises an actual
author caption edit and a different viewer who had already saved the post.

The normal photo-post path does not request catalog matching. An author
can deliberately choose “Look for a catalog match” under the optional
details. That selection stays with the current draft and resets when the
draft is finished. Branded personal photos and plain object photos can
still be posted without a suggestion or retailer URL. The joined local
run is `--group creatorViewerWorkshopReview` (add `--plan` to list the cases).

An empty, readable For You feed lets a visitor choose **Check for new
photos** alongside **Post a photo**. A read interruption is still a Retry,
not a blank catalog. On the author’s own photo page, **Check photo review**
reads the current result; it does not trigger another review or publish.
If a photo becomes hidden, the ordinary unavailable screen takes its
place. These optional refreshes do not add tracking. Use local plan
`node scripts/pilot-regressions.mjs --group photoReadRefresh --plan`.

For the joined photo read and publish candidate, list its local cases with
`node scripts/pilot-regressions.mjs --group workshopPhotoContinuity --plan`.
It covers posting with optional details, early Feed discovery, author-only
review, and a returning viewer’s fresh Search and Saved. Keep the morning
phone checkout separate from this review candidate.

## Photo-first Search candidate

Search labels the primary result types **Photos** and **Creators**. Brand and
category filters are separate, and an explicit price sort is still available
where priced posts support it. The normal photo rows in Search and Saved do
not fill missing price or brand with placeholders. Open the same saved photo
after reopening to confirm it was kept.

When the previously authorized caption flag is enabled, a whole word in an
approved, visible, public photo's caption can surface that photo without a
brand or price. In the workshop example, try looking for something the
caption describes that isn't in the title. Do not ask the tester to search
pending, covered, hidden, or owner-only photos. Those captions do not
contribute to Search and do not appear in the public Feed or public detail.
This candidate does not turn on captions or private photos in Staging.

`node scripts/pilot-regressions.mjs --group photoFirstDiscovery --plan`
lists the local fixture checks. Their browser results cannot establish touch,
VoiceOver, media reachability, account permissions, or results on a real
phone.

If every available Saved photo is unpriced, Saved stays in most-recent order
and does not offer a price sort. Search and category filters still operate on
the same collection. A catalog interruption is not an empty collection, and
a temporarily invisible photo is not removed from Saved.

### One caption edit without losing the Saved photo

Have a creator publish an approved, visible photo with a distinctive word
in the caption but not in the title. A different viewer can find that
word in Search and Save the photo. If the caption changes while the
viewer keeps Search open, **Refresh photo results** checks for the update.
The old word can stop matching without removing the saved photo. A failed
refresh is not a confirmed no-match; **Retry photo search** keeps the query
and the result filter. Search can show a short excerpt of an eligible public
caption only when its wording explains the result.

The isolated `photoCaptionContinuity` group uses synthetic accounts,
real fixture photo uploads and a deliberate edit. It separately checks a
late refresh across an ordinary account switch. It does not enable captions,
change moderation, check hosted permissions, or substitute for the
authorized phone pilot.

To build the caption code path itself into both offline native bundles, run
`node scripts/check-native-pilot.mjs --caption-fixture 'app/(tabs)/search.tsx' components/ProductGrid.tsx`.
The explicit flag only affects
the throwaway loopback export. It does not enable private photos or captions
on the hosted project, start Expo Go, or count as a test on a device.

If a public photo already in Saved cannot load, its card keeps the bookmark
and offers a separate **Retry photo** action. It does not open or save the
post again. If repeated attempts fail, the card says the photo is
unavailable and leaves the rest of the collection alone. A post with no
photo attached has nothing to retry, and a covered or owner-only photo
retains its existing visibility rules.

On the later first-view candidate, a Staging setup choice must have approved,
visible media. Pending, covered, hidden, and known owner-only photos do not
count. If there are four eligible photos, checking again keeps the viewer’s
current eligible choices. Only an explicit fifth selection lets setup
continue. `stagingReviewedPhotoRecovery` simulates the fifth photo’s review
in the loopback browser. It is not evidence that any real photo was reviewed.

The offline `stagingCategoryPhotoSaveLedger` rehearsal starts from a gated
category, completes the first-time picker, and returns to that category
without carrying a guest search. A viewer must still open a photo and
explicitly choose Save. Feedback is optional, stays in the category, and
reports only that section. A simulated lost response and retry leave one
private receipt; the saved photo survives reopening. The one-tap Back
check catches a duplicate collection left by the sign-in/setup detour.
No retailer, real account, or live Staging service is contacted.

`node scripts/pilot-regressions.mjs --group firstViewAndPrivateFeedback --plan`
lists the combined first-time viewer rehearsal. The fixtures model letting
a signed-in viewer report a catalog shortage directly from setup without
sending their choices, skipping setup, or opening retailer traffic. A
later approved photo still requires a deliberate fifth choice. Category
and brand Back use the previous distinct useful screen, not a duplicate
collection or an auth form. From a category, abandoning a drafted complaint
is explicit and never sends it. The separate lost-receipt test uses a
disposable local database. These are offline checks, not hosted permission
evidence or an iPhone pass.

The later `stagingEntryRecovery` fixture checks what happens **before** a
viewer reaches those routes. A real app sign-in screen can be left without
signing in. A gated creator profile offers sign-in rather than an
unhelpful retry, but a signed-in read failure still shows a retry.
A rejected setup minimum rechecks the catalog without replaying setup,
and two signed-in fixture accounts on one browser keep different
choices. Run the group with `--plan` to see the cases. These are offline
checks and leave private photos and hosting unchanged.

## Creator photo review (later candidate, offline)

Run `node scripts/pilot-regressions.mjs --group creatorPhotoPilotReview --plan`
to list the isolated checks. Remove `--plan` to run them. They check the
creator’s public name separately from the product brand, exact approved
caption words on scoped photo collections, keyboard Back when a match
changes or disappears, and a creator refresh that keeps the search but
does not show an unverifiable result. A separate creator posts a fabricated
workshop photo using the app. The viewer can send private Ledger feedback
about its creator page without publishing what they searched for or saving
the photo automatically. The fixture loses the first feedback response and
requires a retry; the isolated database still records only one receipt.

This later candidate is not the pinned phone preview. An Expo export
compares source files inside the two native bundles offline; it does not
prove that a physical phone opened the right build or that Staging has
eligible photos. The offline feedback receipt is not a real submission.

`node scripts/pilot-regressions.mjs --group linkedPhotoPilotRehearsal --plan`
shows the combined later candidate. It keeps startup recovery, creator
discovery, and voluntary private feedback in one source revision. The
first-time viewer rehearsal uses staged address routing with an isolated
server; the separate authored-photo rehearsal uses a fully local
creator and viewer. The two are not a production or physical-device test.

The offline `returningPhotoPilotRehearsal` starts at a category that requires
Staging-style sign-in. An already configured viewer gets back to that category,
opens a photo, and opts into Recently Viewed without backfilling earlier views.
A separate explicit Save survives sign-out and re-entry; the category and history
searches reset, and the guest sees neither the old category cards nor the
private history. Companion checks cover a second viewer and withdrawn photos.
This is synthetic browser evidence, not a phone result or a change to Staging.

The later opt-in history candidate records an entry only after a public
photo actually loads. A title-only post, a failed load, and a covered
photo do not add a Recently Viewed item. Re-covering a viewed photo
does not fetch the covered image or erase the viewer’s local entry.

The integrated returning-photo and source check uses the exact fixture
image and preserves the existing Save after re-entry. Viewing, saving,
and reopening the post do not launch a destination. A deliberate **Open
Link** opens only the mock destination and records one attempt, not a
merchant visit or payment. This is not the pinned phone QR.

The combined creator block and library check gives the returning viewer
one explicit Save plus two genuine loaded-photo history entries after
opt-in. A successful block hides just that creator’s photo from Saved,
Recently Viewed, and a direct link, including the optional source. A
failed unblock keeps it hidden. A deliberate successful unblock makes
the old Save and history entry available again without new writes.
This local rehearsal uses two fixture creators, not actual accounts.

The `creatorDraftAccountBoundary` browser rehearsal signs out of Studio in
another tab while the first creator’s *already sent* photo upload is pending.
The old acknowledgement may arrive, but must not insert a post or schedule
its review. The second creator sees an empty draft and can deliberately
publish a different image and caption with no price or retailer link. The
fixture simulates storage and review; it makes no claim that an abandoned
object was automatically deleted from hosted storage.

While a Studio photo chooser is unfinished, the old preview is not
permission to publish it. The creator can explicitly keep the current
draft, or leave Studio and return with its original title and photo.
Leaving invalidates the unfinished chooser; its late selection cannot
replace the preview or produce a publish. A current chooser still needs
to settle before Save/Publish becomes available. The isolated browser
rehearsal confirms the submitted photo bytes match the intended selection.

The later Studio progress cue distinguishes uploading a photo, waiting
for the post to save, and the actual **Post saved** receipt. An uploaded
image alone is not a post. The browser fixture holds the insert response
at the second stage and verifies the cue is a polite live region outside
the button. It later verifies a confirmed save even when photo review
has not completed. This does not establish native screen-reader behavior
or whether a hosted photo is already visible.

The joined Stage-style browser rehearsal publishes an actual app-selected
fixture JPEG after an incompatible HEIC and a failed upload. The insert
receipt and simulated failed review are distinct: the app says the post
was saved, while the owner can still see that photo review is pending.
The owner edits only the title. The photo path, caption, pending state and
absence of a retailer link stay unchanged. This author is not on the
separate replacement fixture allowlist, so even the synthetic replacement
switch exposes no controls. No hosted preview, account or deployment is used.

On the later optional-source candidate, **Check link** refreshes the open
photo without opening a site or changing a Save. Opening and sharing the
previous link are unavailable while that check is pending. If the creator
removed the destination, the same photo, caption, and Save remain; the
source controls disappear after the refresh. This does not continuously
validate off-site links or measure retailer visits.

On the combined creator and returning-viewer candidate, a failed photo
refresh hides the cached destination and never claims the creator removed
it. A deliberate retry restores the last successfully fetched photo,
source and existing Save. Only the later successful read of a removed
source can say the link is gone. The browser verifies no outbound attempts.

The subsequent optional-source test also reproduces an unchanged link,
a changed safe destination, and a removed link in a single open photo.
PENCHANT announces each result without claiming to have contacted the
retailer. The deliberate opening records only one local attempt and
hands the exact updated fixture path and query to a stub, never to a
retailer. The existing photo and Save survive.

Checking a link is associated with the uninterrupted viewer session.
Signing out in another tab or signing back in as the same person never
brings back an earlier link-check message.
The newer first-account Staging rehearsal tests both ways the fifth photo
can be unusable: a covered row and an apparently eligible row whose image
fails. Neither qualifies for a selection. The form preserves four chosen
photos, allows signed-in private Ledger feedback, and only advances after
the fifth image loads and the viewer deliberately chooses it. No live
catalog, phone account, or hosted rule was modified.

The same walkthrough also holds the confirmed write’s Ledger receipt,
edits the local feedback draft, and restores it to confirm exactly one
private report while the four photo choices remain unchanged.

A public photo without a product link has a neutral **Refresh photo**
action. It can reflect a later source addition on the same screen without
changing a Save or sending someone to a store. There is still no empty
source button while no link exists, and a destination appears only as an
optional link after the author has supplied it.

A pending source share or clipboard copy belongs to the viewer session
that started it. An old failure cannot disable the next viewer’s Share
control or overwrite that viewer’s successful copy message.

The short-screen keyboard path is preserved: after a failed automatic
copy, Tab from **Share store link** reaches the read-only fallback input
before the optional refresh control.

To keep different code revisions separate, a clean committed checkout
can run an isolated browser suite with `--evidence /tmp/pilot.ndjson
--evidence-for <exact Git revision>`. Place the new receipt outside the
worktree. A changed checkout makes that result interrupted rather than
an exact-revision pass. Use `summarize-pilot-evidence.mjs --require-revision
<exact Git revision> <receipt files>` to refuse mixed or unbound evidence.
Ordinary receipts still measure local timing. Neither mode verifies a
device, installed dependencies, or the contents of a hosted project.

A failed setup thumbnail can retry without reloading the catalog or
unloading the viewer’s other four selections. The media-only action is
bounded to two attempts for the current set of approved photos. It needs
an actual loaded image before the fifth choice becomes available.
**Check for photos** is still the separate way to ask for a changed
catalog. This rehearsal uses isolated photos and feedback only.

If both local retries fail, keyboard focus moves to the existing full
catalog check. There is no third automatic attempt or blind setup
completion. The active viewer can choose the full check after their
connection or photo availability has changed.

The cold-category rehearsal starts with no matching photos. A different
creator publishes a real fixture image from **Post a Photo**, with no
store link. The returning viewer’s first read fails and displays a retry,
not another empty state. Retrying in the same category preserves search,
shows the exact authored photo, and only a deliberate Save persists
after restart. It records no external attempt and changes no live data.

The walkthrough uses Back to restore the category search and focused
post, then the actual Profile tab to show Saved before restarting.

A held public thumbnail request can still fail for a new session if the
browser joins the same read. The signed-out/signed-in setup exercise
separates that real media error from local choices, receipt state and
retry limits: the second account starts with no selection and gets its
own retry attempts. Both exercise accounts are synthetic.

The spare-photo rehearsal holds the sixth approved thumbnail open while
the five actual photo choices load. The viewer can finish setup with the
five they selected, without waiting for the spare or including it by
accident. This is a local synthetic response, not a hosted performance
measurement.

After the viewer deliberately keeps the first community photo, a local
mock withdraws it. Refreshing the open photo hides its caption, picture,
and actions. In Saved, “Your saved photos aren’t available” is not
treated as an empty bookmark list. The viewer can recheck in place,
without another Save. When the mock restores the same approved post,
its existing bookmark reappears; the app did not contact a real service.

A temporary Saved catalog outage is shown as a read failure, not a loss
of bookmarks or a successful check. A retry after the outage finds the
same restored photo while keeping the existing Save.

The optional browsing-history extension opts in separately, does not
backfill the earlier view or bookmark, and records the actual reopened
photo once it loads. When that approved photo is temporarily unavailable,
both views hide it. A later read restores its appearance in both without
creating a Save or an external-link attempt.

An optional PENCHANT share-link check that stalls now releases the
checking state after eight seconds. It tells the viewer to try again
without ever displaying a link based on the timed-out read. The viewer
still needs two deliberate actions: a successfully verified public read,
then copy or open share options. This does not check merchant traffic.

A deliberate recheck immediately disables the previous copy action,
even before the next on-screen update. The older result cannot be used
while a fresh guest availability decision is still pending.

Optional product model and alias terms have independent short deadlines.
If either term source stalls, the genuine catalog photos and the terms
from the other source still appear. A stale late term does not change the
current search results; a later deliberate refresh may obtain it.

A core photo catalog read that does not answer has one eight-second
budget, including any compatibility read for the missing caption column.
The Feed shows its existing retry state rather than invented inventory
or a falsely empty catalog. A new intentional retry uses a new read;
its verified photos do not depend on the previous request finishing.
This protects the isolated pilot flow, not the reliability of hosted
Staging or of an iPhone connection.

In the independent invite recovery rehearsal, the original photo is
withdrawn while a guest signs in. A separate author publishes an actual
fixture image with a caption and no store URL. The now-signed-in visitor
retries a failed Search read with the same query and Photos filter, then
finds that new post by its caption. Only a deliberate retry of Save
sticks after reloading; neither the withdrawn caption nor an external
purchase action appears. The rehearsal uses an isolated catalog.

The joined invite rehearsal also holds the core Search read rather than
returning an immediate outage. The existing filter, field and internal
navigation are recoverable; a late response from the abandoned request
cannot override the replacement or expose the withdrawn photo.


The combined private feedback rehearsal opens Ledger while the invite
recipient is seeing the Search recovery state. One isolated request
receives no acknowledgment before retry; the operator fixture counts
one Search blocker, while anonymous and signed-in visitors cannot read
it. Closing Ledger keeps the query and Photos filter and returns focus
to its opener. The visitor can then retry Search and explicitly save the
new photo. This does not enable Ledger or collect hosted feedback.

For a withdrawn invite opened directly, activating **Find another photo**
with a keyboard hands focus to Search without carrying the withdrawn
photo or another account’s query. Clicking the action with a pointer
keeps normal focus behavior. The existing return to a surviving Search
result still restores that result, and returning from a withdrawn result
preserves the earlier query and filters. No native keyboard is opened by
the web focus handoff.

When the direct photo page is recovering from a catalog outage, a
keyboard retry keeps a clear next action. Retry remains focused if the
read still fails. A successful read moves focus to the resolved photo
heading; if the photo is genuinely unavailable, it moves to **Find
another photo** instead. A new keyboard or pointer action during the
read cancels automatic focus, and the native app does not autofocus a
web control.


If a signed-in viewer's Saved read never replies, the recovery state
appears instead of an empty list. The independent Likes read is not
blocked. **Retry Saved** only rereads bookmarks, and a late reply from
the original read cannot erase the confirmed bookmark or replay a
write. This is an isolated test of the client’s behavior, not a
statement about hosted response times. The same independent recovery for
**Following** keeps For You and already-confirmed Saved available.
Retrying Following does not refresh the whole catalog or turn a read
error into an empty list or into recommendations.


A held Profile-details read now exposes the existing Retry control after
eight seconds. The Saved list and typed Saved filter remain independent.
Retry rereads only the signed-in viewer's profile and a late name from
the superseded request cannot replace the displayed profile. Leaving the
screen cancels the pending timer instead of presenting a failure there.
This is an isolated read-only recovery rehearsal, not a hosted timing claim.


Edit Profile keeps Back available while loading and shows the existing
Retry action after an unanswered read. The editor does not invent an
empty draft, upload a photo, or save changes. A late reply from an
abandoned editor cannot reopen it or initialize the next draft.
Both this editor and the main Profile details use the same bounded
read; leaving either cancels the pending timeout without a false error.

During a deliberate profile save, a visible, polite status explains
whether the photo is uploading or the app is waiting for the profile
write. A slow response does not claim the save finished, unlock a
second submit, or repeat the request. An explicit failure keeps the
draft and returns the Save control. Verify a rejection and one
deliberate retry separately from a successful delayed confirmation.
Use only synthetic profiles for this check.

The pilot sign-in displays a status while the existing request is
pending instead of changing the control to an ellipsis. A slow response
does not start another request or change the promised return screen.
Verify the original validation error can still be retried deliberately,
the password stays hidden, and the intended screen opens only after
successful sign-in without an automatic Save.

Invite rehearsal: wait on a deliberate sign-in with the intended photo
still selected. On success, an approved photo returns to the same page
without a Save or external click. If the photo is withdrawn while sign-in
is pending, do not reveal its caption or bookmark it. Offer another photo,
allow a signed-in private report about the blocked Search, and expect a
Save only after the viewer explicitly chooses one.

For a slow post edit, the status explains that the existing write is
waiting for a reply. It does not submit again or confirm a draft that
hasn't been saved. When the server detects an overlapping edit, the
waiting message gives way to review of the latest caption. In the
fixture, the newer caption wins while an independent title draft can
still be saved deliberately. The approved photo and absent retailer
link are unchanged.

If the connection does not return the result of a post edit, check the
latest version without sending the edit again. A matching post needs no
retry. A different latest version keeps the draft for review; only an
explicit new Save may submit it. A failed verification read has its own
Retry post refresh control and is not permission to resubmit. In all
three cases, check the original photo and optional link independently.

After the author checks an uncertain reply, a separate confirmed viewer
should be able to find the updated photo by a word in its approved
caption, explicitly keep it, and find it again after reopening Saved.
The viewer must not see edit controls or need a retailer link, and the
viewer’s Save must not replay the author’s edit.

Feed and photo detail announce an in-flight bookmark Save or Remove
instead of treating the optimistic state as confirmed. Only that
bookmark control is busy. Likes stay independent, and an intentional
Save or Remove is never replayed automatically.

If a bookmark’s confirmation is lost, verify the original operation
with a read of Saved rather than resending it. Confirmed applied and
not-applied changes have different outcomes. An unavailable read leaves
an explicit retry for reading Saved, not for writing again. Check both
Save and Remove, including a removal initiated in Saved, and verify
Likes and external links remain independent.

During two pending bookmarks, open the first photo from Feed. If its
write reply is lost, the confirming Saved read must not acknowledge or
clear the other photo’s pending control. Confirm the second only when
its own response arrives. Reopen Saved and verify both intentional
bookmarks persist, with no automatic Like or external visit.

A returned Saved page cannot by itself prove that an exact photo is
absent. During an uncertain bookmark update, check missing target rows
within the same signed-in account and read deadline. If that check
fails, an explicit Retry saves checks the same target again without
sending another bookmark change. This is a receipt check, not full
Saved pagination.

In an app configured for public post sharing, an exact shared-photo route
can recover an approved public image absent from the discovery snapshot.
The fallback uses only the existing guest read, requires a public storage
path matching the creator, and still respects the viewer's creator blocks.
An unanswered lookup is retryable; a hidden or blocked photo stays
unavailable. Discovery itself is unchanged. This is not a hosted link or
device test.

The next candidate also resolves an older Saved photo when a confirmed
bookmark is present but its approved public post is outside the discovery
snapshot. Profile searches only already-saved missing IDs, applies the
same public photo checks and signed-in creator blocks, and preserves
bookmark order. A temporary public read outage in Saved is retryable
without writing another bookmark. The discovery feed is unchanged.

The combined candidate checks the whole invite → sign-in → explicit
bookmark → restart → Saved → photo journey. Its synthetic bookmark is
past the first Saved page and its approved public photo is absent from
the discovery snapshot. The viewer's Saved read and bounded anonymous
photo read are separate. A late summary after sign-out cannot populate
the next session's collection. None of these checks distributes the app
or makes a production or hosted Staging change.

A photo explicitly marked hidden by the current catalog is not treated
as merely outside its page. Detail and Saved do not use the public
recovery read for those known hidden IDs; only a later catalog refresh
can change that observation. The isolated invite check covers a post
withdrawn while the viewer signs in, alongside the separate test for
a visible approved photo that genuinely falls outside the feed.

The exact older-photo page can look up its creator's already-public
display name if the discovery snapshot did not include that creator.
This credit must not hold back the photo, the existing creator-profile
action, or the optional source link. A failed credit lookup leaves the
generic profile action available. Moderation and blocking rules are
unchanged.
