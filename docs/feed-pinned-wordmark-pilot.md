# Feed wordmark pilot

`EXPO_PUBLIC_PENCHANT_FEED_WORDMARK_ONLY=1` leaves only PENCHANT pinned
when the loaded Feed scrolls. The subtitle, staging notice, mode controls,
category action and reaction notices are still available at the top of the
scrolling content. There is only one wordmark. Following and For You remain
keyboard selectable. Loading and recovery screens keep their full controls.

The browser fixture uses several synthetic posts and observes actual scroll
position and keyboard focus. It does not establish physical iPhone scrolling.
Unchanged builds keep the current Feed header unless the flag is set.

## Returning to the browse controls

On the loaded opt-in Feed, tapping PENCHANT returns to the top without
reloading the catalog or switching between For You and Following. On the
web, keyboard activation leaves focus on the current Feed tab control.
The wordmark is still a heading and remains non-interactive during the
initial catalog loading/error screen.

In Search, the search bar still scrolls away above the three-column photo
wall. Reselect the active Search tab to return to the bar without resetting
the query or reloading previously displayed results. Back from a photo
still restores the previous item and wall position rather than jumping
to the top.

`node scripts/pilot-regressions.mjs --group browseReturnControlsRehearsal`
checks both paths with synthetic photos. This local rehearsal does not
enable a hosting flag or establish physical phone behavior.

## Photo-first browse candidate

The signed-in Discover photo-wall pilot also keeps the **Photos** results
filter to three columns after a search. Open a photo to read the post. Text-only
matches remain available under **All**, not as placeholder tiles in **Photos**.
If only part of the query matched, the photo wall says so. Other result types
retain their normal search layouts. The loaded-feed wordmark action and Search
tab action do not reload results.

Rehearse the exact checkout with:

```powershell
$revision = git rev-parse HEAD
$evidence = Join-Path $env:TEMP ("penchant-photo-browse-" + [guid]::NewGuid() + ".ndjson")
node .\scripts\pilot-regressions.mjs --group browsePhotoFirstRehearsal --evidence $evidence --evidence-for $revision
```

These checks use synthetic loopback photos. They do not seed or change the
hosted Feed and do not test a physical phone.

### Touch interactions in the filtered Photos wall

Where the Discover gesture and private-collection pilots are enabled, a double
tap likes a visible eligible photo without opening it or toggling off an
existing Like. A hold opens the private collection picker. With the drag pilot
enabled, lift the photo over a collection to add it there without making a Save
or disclosing the list to another user. These actions stay bound to the signed-in
viewer and the current eligible results.

Run `node scripts/pilot-regressions.mjs --group typedPhotoGestureRehearsal` for
viewport touch simulation, private-list reload, no-image boundary and preserved
typed Search query. This is local browser evidence, not a physical iPhone test.

The same visible-photo rule applies to the starting Discover page, later pages
and filtered results. The rehearsal expects withheld synthetic images to stay
out of the wall without an image request; it does not verify live policies.


With the same organizer pilot enabled, focus an eligible Discover photo and
press **Shift+F10** to open its private collection picker while leaving Enter
for post details. On native, the focused photo offers the **Organize photo**
accessibility action. No new controls are drawn over the wall, and the action
is unavailable when the existing hold cannot be used. The keyboard rehearsal
checks the browser path only; physical screen readers still need verification.
### Add-only double-tap on Feed photos

The separate main Feed pilot uses two quick touches on a visible photo to
add a Like without opening the post. Another double-tap leaves the Like in
place. A single touch still opens the post, and Enter and mouse activation
open immediately. The existing Like button remains available. An interrupted
or unavailable Like is not described as complete. The hold gesture for saved
photos is unchanged.

Run `node scripts/pilot-regressions.mjs --suite touchMainFeedDoubleLike` for
mock-browser proof of refusal then retry, the add-only behavior, hold, and
normal post opening. The pilot is off by default; physical-device verification
is still required.

### Hold a Feed photo and add it directly to a private collection

When the existing independent-collections option and the Feed hold pilot are
both enabled, a visible eligible photo can be collected without bookmarking
it. The additional Feed drag flag lets a web rehearsal drag the held photo into
a list. Lifting after an interruption or outside the tray does not add it;
the list button is still available as a simpler alternative. Collection
membership stays local and separate from the Save and Like controls.

`node scripts/pilot-regressions.mjs --suite touchFeedCollectionDrop` exercises
cancel, outside drop, completed drop, and returning to the private list using
synthetic photos. This is not a physical-device or hosting test.


For the combined Feed rehearsal, run
`node scripts/pilot-regressions.mjs --suite touchMainFeedLikesAndCollectsSamePhoto`.
It likes an eligible photo after retry, leaves the Like intact on repeat,
cancels or drops outside a private list without adding, completes one private
drop for the same photo, and checks the collection after reopening Profile.
No Save or link is required. Feed and Discover pilots remain off unless their
existing and new opt-in flags are set deliberately.


### Native photo-wall tap candidate

Discover and the category photo wall can opt in to the same add-only Like
gesture on native using `EXPO_PUBLIC_PENCHANT_NATIVE_GRID_DOUBLE_TAP_LIKE`
along with the existing wall flags. A quick gesture must originate from one
finger on the same photo. An accessibility activation, canceled contact, or
a longer press does not count as a double-tap. This flag is off by default.
Contact classification is unit-tested and existing browser gestures are
rehearsed separately; no physical native gesture is verified here.
