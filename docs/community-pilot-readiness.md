# Readiness check: pinned demo vs. community candidate

This is a local, read-only worksheet. It does not start Expo, contact Staging,
install migrations, grant permissions, create a public host, collect feedback,
or promote a candidate. Do not substitute a newer feature candidate for the
pinned phone demo.

## Pinned morning demo

- Use `dot/photo-discovery-pilot` at
  `c357c12a83f8b5cfe74bf35ebf41577035de3847` for the prepared Expo Go route.
- A returning viewer walkthrough needs one visible, approved test photo, a
  signed-in Staging viewer, and a Save that survives reopening. A product
  link is optional. If a photo has one and the viewer chooses to open it,
  record the exact destination separately; missing links do not block the
  photo walkthrough.
- New-account setup on that exact version needs five visible approved photos.
  A five-photo observation is not a real phone sign-in or onboarding pass.
- Keep no-QR fallback ready. Expo's `--check` checks local configuration, not
  a real QR, a connection, a credential, or a Staging permission.
- Only log a device check once it happened on the exact version being reported.
  Use `null` when unverified, not `false` or guessed results.

## Later community candidate

Use `dot/community-pilot-ready-for-review` at
`a3d4b4ed8eeef6d53ccf82b759e8858d0aac4fbb` as a separate source. Only when an
authorized operator has established the Staging environment, run the
read-only `scripts/staging/read-community-pilot-capabilities.sql` in its SQL
editor. It reads effective grants and object metadata, not user records,
products, or feedback text. Copy the object in the `community_schema` value.
Do not run against production. The SQL output cannot authenticate which
project generated it, nor does it replace role, device or feedback tests.

## Local worksheet

On an authorized Staging observation, change `basis` to `operator-staging`,
fill in the observed timestamp and relevant fields, and keep unknowns
`null`. Run `node scripts/check-community-pilot-readiness.mjs observations.json`.
Use the later exact SHA only for later candidate observations. The script does
not infer exposure or approval from reported flags. Observations older than six
hours or in the future do not qualify as current evidence. Read
`returningViewerWalkthrough` for the core photo flow and
`optionalExternalDestination` for the separate handoff. The legacy
`returningBuyerWalkthrough` field indicates the older combined check only.

```json
{
  "version": 1,
  "basis": "synthetic-fixture",
  "projectRef": "vmyxehlsuxkgfebbbzmv",
  "sourceSha": "c357c12a83f8b5cfe74bf35ebf41577035de3847",
  "observedAt": "2026-12-20T15:45:00Z",
  "device": {
    "trustedNetwork": null,
    "matchingExpoGo": null,
    "realQr": null,
    "signedInStagingViewer": null,
    "photoOpened": null,
    "explicitSave": null,
    "savePersistedAfterRestart": null,
    "externalDestinationOpened": null
  },
  "catalog": {
    "visibleApprovedPhotos": null,
    "exactOutboundDestinations": null
  },
  "schema": null,
  "optional": {
    "ledgerAuthRolesVerified": null,
    "tasteSkipAuthRolesVerified": null,
    "captionPermissionsVerified": null,
    "captionReadBoundaryVerified": null,
    "approvedGuestShareHostVerified": null
  }
}
```

For a first-time viewer on the exact pinned phone revision, optionally add:

```json
{
  "firstView": {
    "separateNewStagingViewer": null,
    "completedRequiredTasteSetup": null,
    "foundPhotoFromFeedOrSearch": null,
    "explicitlySavedAndReopenedPhoto": null
  }
}
```

Use the same fixed outcomes as the workshop observation below. Five
eligible approved photos is a catalog prerequisite, not evidence anyone
completed setup. Use a separate new disposable Staging viewer account.
Have that person complete setup, find a photo from Feed or Search, save
it on purpose, then reopen PENCHANT and find the same photo under Saved.
Add no account identifiers or screenshots. A complete coached attempt stays
separate from an unassisted one. A browser rehearsal, a returning viewer,
a merchant opening, or a different revision does not substitute for
this observation. Older worksheets still work and leave `firstView`
unproven when it was not checked.

For the separate workshop observation on the same pinned phone revision, add
this optional field to the local worksheet:

```json
{
  "workshopLoop": {
    "separateCreatorAndViewer": null,
    "creatorPostedWithoutProductLink": null,
    "viewerFoundThatExactPhoto": null,
    "viewerSavedAndReopenedThatPhoto": null
  }
}
```

Record `"unassisted"`, `"coached"`, `"blocked"`, or `null` (not tested) for
each step. Use different disposable test accounts. A seeded photo in Saved
does not prove the viewer found the new creator’s post. A coached
demonstration can still be useful, but does not count as an unassisted pass.
A successful report describes the observed session, not launch approval.

Do not add credentials, domains, retailer URLs, visitor IDs or raw feedback to
the worksheet. Keep files private. An off-site opening is not proof of retailer
traffic, a sale, or billable activity.

## Caption privacy evidence

The SQL worksheet reads only whether the caption column exists and whether
the two browsing roles have effective direct read grants on it. That tells
you nothing about which rows those roles can see. A successful screen check
or a creator editing their own caption is not evidence of the read boundary.
Keep captions off until an authorized staging operator verifies, with
disposable accounts and synthetic photos, that guest and other-account
responses do not contain withheld captions and that the author path still
works. Record that separately as `captionReadBoundaryVerified`; leave it
`null` without that observation. Older worksheets remain readable but do not
satisfy the new gate. No worksheet result approves rollout or changes grants.

### Check the catalog tally against the same observation session

If you recorded the individual photo observations, avoid copying the numbers
by hand. Leave both summary catalog counts at `null`, then add
`--catalog-observations ./catalog.json` to the readiness command. The catalog
file must have the same `version`, `basis`, `projectRef`, `sourceSha`, and
`observedAt` as the readiness worksheet, plus a `listings` array in the
[local catalog format](local-pilot-fixtures.md). Use invented fixture labels.
Keep both files local; no URLs, names, account identifiers, or passwords are
needed. If you also wrote totals on the worksheet, the counts must agree.

This compares two records from one reported session. It doesn't visit the
site, establish that the operator actually saw the photos, or turn an offline
fixture into a device pass. A pending photo cannot fill the fifth slot, and
opening an external link remains optional for the returning viewer.

The report separates the phone preflight (same trusted network, matching
Expo Go, and an actual QR) from finishing the full workshop walkthrough.
A coached step on its own does not mean the walkthrough finished. Say
**coached** only when the evidence records every step and the viewer’s
actual Save survived reopening. Incomplete evidence remains **not yet
proven**. Impossible calendar times, synthetic observations, and a
different revision cannot establish a current physical preflight pass.

Use `--format brief` for a compact, counts-only operator handoff. The
ordinary invocation still prints JSON. The brief gives separate lines for
phone preflight, returning viewer, new viewer, creator-to-viewer pass and
optional source; an unobserved or out-of-date step is not a pass. It can be
combined with `--catalog-observations` and does not print input rows,
project/commit identifiers, private fixture labels or credentials. Keep
the resulting brief private with the operator.

The private handoff labels worksheet totals as operator-reported, distinct
from same-session audited photos. It does not ask someone to repeat a
completed setup. A blocked step gets an explicit follow-up once the
returning-viewer demo is verified; until then missing phone prerequisites
stay first. Optional destinations never gate the core photo demo.

An otherwise approved, visible photo with a failed image load is not the
same as a row with no successful image check. The private handoff reports
these separately from usable photos and suggests retrying missing images
before treating the count as a shortage. Repeated attempts at the same
operator-identified photo count once; an earlier failure for a photo
that subsequently opened is not reported as a current blocker.


The audit joins observations only if project, revision, observation
basis, version and exact UTC instant agree. Equivalent UTC fractions
are accepted as the same instant; different fractions are not. The
freshness window preserves microseconds, including when an observation
is fractionally in the future. A matching fresh audit showing zero
eligible photos or zero verified optional destinations while the
phone worksheet says one was opened adds a private recheck prompt.
This does not turn the absence of a link into a photo-discovery
blocker, prove that a photo was never visible, or authorize rollout.
