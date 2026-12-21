# Feed wordmark pilot

`EXPO_PUBLIC_PENCHANT_FEED_WORDMARK_ONLY=1` leaves only PENCHANT pinned
when the loaded Feed scrolls. The subtitle, staging notice, mode controls,
category action and reaction notices are still available at the top of the
scrolling content. There is only one wordmark. Following and For You remain
keyboard selectable. Loading and recovery screens keep their full controls.

The browser fixture uses several synthetic posts and observes actual scroll
position and keyboard focus. It does not establish physical iPhone scrolling.
Unchanged builds keep the current Feed header unless the flag is set.
