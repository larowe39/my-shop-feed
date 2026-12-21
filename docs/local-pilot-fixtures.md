# Five local synthetic pilot fixtures

The checked-in first-account onboarding completion requires five distinct
product selections. First check whether the already-approved Staging
catalog has at least five visible synthetic listings with usable photos.
If it doesn't, this pack offers five replacement-ready fictional examples;
it does not access or modify Staging.

From the repository root, choose a new directory in PowerShell:

```powershell
node scripts/generate-pilot-fixtures.mjs --out "$HOME\penchant-pilot-fixtures"
```

The same command works in Bash with
`--out "$HOME/penchant-pilot-fixtures"`. The parent directory must exist;
the output directory must not already exist. The tool writes five original
320 × 400 PNG illustrations and `listings.json` containing the titles,
categories, prices, image names and expected example store URLs. It needs
no credentials, makes no network requests, and does not seed any data.

Check the files locally using `node scripts/test-generate-pilot-fixtures.mjs`.
If Joe separately approves a hosted trial, a trusted Staging operator can
review the images and use the approved fixture path to add only missing
synthetic examples. Do not add examples to production, enable flags,
loosen permissions, or treat this pack as hosted or iPhone evidence.
An existing approved returning buyer can still test Save and Open Link
with one known synthetic listing while first-time setup remains pending.

## Preflight the two pilot paths separately

```powershell
node scripts/check-pilot-catalog.mjs --pack "$HOME\penchant-pilot-fixtures"
```

The check validates the actual local photo bytes (dimensions, decoding, and
duplicates) and any example links without following them. A single usable
photo supports the returning-viewer Save and reopen walkthrough even
without a brand or link. First-account setup needs five distinct eligible
photos. Use `--require external` only for the separate optional link
walkthrough; a missing or invalid optional link does not disqualify a
usable photo. A pack
that passes is ready for **local review only**, not proof of an available
Staging catalog or working live destination.

After an authorized operator actually sees the approved fixtures on the
device, they may record the minimum observations using invented labels only,
never IDs, credentials, photos or destination URLs. Keep this file local.

```json
{
  "listings": [
    {
      "fixtureLabel": "sample-01",
      "approvedSynthetic": true,
      "visible": true,
      "photoOpened": true,
      "storeOpenedAsExpected": true
    }
  ]
}
```

`node scripts/check-pilot-catalog.mjs --observations ./pilot-observations.json`
summarizes the operator's observations. Use `--require returning` to treat
one suitable fixture as sufficient for the returning-viewer path, or
`--require onboarding` for five eligible photos. The default checks both
photo gates, not the optional link. Use `--json` for structured
output (labels are not echoed). A URL written in the input is not evidence
that its destination opened. A covered or hidden post is not a usable photo
fixture. Exit code 1 means the selected gate is short; 2 means malformed
input. Nothing is uploaded, no retailer is contacted, and the report cannot
declare a physical pass.

PENCHANT itself is a photo-led social discovery app. Creators post objects
they own; others find and save the photos, and an optional link leaves
PENCHANT for the product's website. No checkout is part of these checks.


## When an offline build runs out of temporary storage

The isolated browser and native runners check free disk space and available
file slots before starting a bundle. A resource warning is not an app result.
No completed receipt is overwritten, and earlier browser cases that finished
remain useful. Clear only completed local export folders or choose a roomier
temporary location, then retry the missing checks from the same clean revision.
The preflight is advisory on filesystems that do not report capacity; passing
it does not guarantee a concurrent build cannot exhaust the same disk.


## Photo-led creator and returning-buyer rehearsal

List the isolated browser cases with:

```sh
node scripts/pilot-regressions.mjs --group studioPhotoLedCreatorBuyerRehearsal --plan
```

Remove `--plan` to run the group. It covers posting a photo without making
a product choice, explicitly applying an optional caption-derived category
on a small touch layout, and a tagged post with a lost initial reply that a
different signed-in fixture buyer finds, saves, reloads and opens at its original
optional source. The tests use a local fixture. The last step captures an
attempted open and does not contact a retailer, count a billable visit, or
test payment. The caption suggestion uses local catalog labels, not image
recognition, and does not attach an exact catalog item.

Offline native exports check bundle/source compatibility only. This group
neither runs on a physical iPhone nor changes hosted staging, production, or
release candidate settings.


## Optional catalog review from a starter suggestion

```sh
node scripts/pilot-regressions.mjs --group studioOptionalCatalogReviewContinuity --plan
```

Remove `--plan` for the isolated browser rehearsal. It keeps a late result
out of a different draft, checks recovery when an explicitly chosen product
retires, preserves keyboard focus through an inconclusive check, and verifies
that a different synthetic buyer can still find, save and reopen the original
recovered photo. Source links are optional and no actual retailer opens.
The group uses fake records only and does not validate a physical iPhone or
change a hosted service.
