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
