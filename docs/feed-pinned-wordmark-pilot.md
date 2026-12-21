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
