# Feed wordmark pilot

`EXPO_PUBLIC_PENCHANT_FEED_WORDMARK_ONLY=1` leaves only PENCHANT pinned
when the loaded Feed scrolls. The subtitle, staging notice, mode controls,
category action and reaction notices are still available at the top of the
scrolling content. There is only one wordmark. Following and For You remain
keyboard selectable. The same pinned wordmark stays in place during loading, an initial feed error,
and retry. Recovery still keeps the browse and mode controls available.

The browser fixture uses several synthetic posts and observes actual scroll
position and keyboard focus. It does not establish physical iPhone scrolling.
Unchanged builds keep the current Feed header unless the flag is set.

## Offline photo and recovery rehearsal

Run the revision-bound browser group from this candidate:

```powershell
$revision = git rev-parse HEAD
$evidence = Join-Path $env:TEMP ("penchant-pinned-feed-" + [guid]::NewGuid() + ".ndjson")
node .\scripts\pilot-regressions.mjs --group pinnedFeedRecoveryRehearsal --evidence $evidence --evidence-for $revision
```

These synthetic cases cover late photos, a failed thumbnail that can be retried
without loading the whole Feed again, keyboard focus after a failed and a
successful catalog retry, and keeping Following selected after a refresh
failure. They do not deploy anything or verify live photos or native scrolling.
