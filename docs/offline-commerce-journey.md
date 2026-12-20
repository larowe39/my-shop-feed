# Offline creator-to-viewer acceptance

Run this from a candidate checkout with dependencies installed:

```sh
node scripts/pilot-regressions.mjs --group commercePilot
```

The lead browser case walks the same fixture listing through two distinct
accounts rather than unrelated posts. PENCHANT does not process purchases;
this exercise ends when the viewer opens the exact external product link.

- The initial seller opens Upload, confirms an email in the fixture, completes
  the five-product setup, publishes, and edits one confirmed listing. A failed
  photo write and a catalog read outage must not duplicate the listing or image.
- Search as a guest and open that exact listing. The new buyer signs in from
  Save; authentication returns to the listing without writing a bookmark.
- A first Save failure can be retried. Only one bookmark is written, to the
  buyer account, and it reappears after a browser reload. A failed removal
  restores the card; retry removes only that buyer's bookmark, and Undo
  restores that same listing.
- Reopen the same listing from Saved. Its edited price, existing image, and
  exact store destination, including the query string, still belong to that
  listing. The buyer never sees a seller edit control.

Everything runs on the loopback fixture; the synthetic external link opens against
an intercepted response. The five onboarding photos come from the audited
local pack and are all decoded by the real browser. This does not deploy or verify App Store, real email,
checkout, Staging, camera selection, or an iPhone. Keep the pinned release
candidate unchanged until the separate physical acceptance pass.

## Automated PR check

The optional Commerce Pilot GitHub workflow runs the same local fixture gate
on code-changing pull requests to `main`, with an on-demand entry point after
that workflow is on the tracked branch. It uses read-only repository access,
won't run on every branch push, and needs no Supabase or production secrets.
Adding it to an offline candidate does not run it on GitHub, make it required,
or release an app. GitHub check status and the physical pilot are separate
evidence.
