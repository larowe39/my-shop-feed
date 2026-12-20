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
duplicate pixels even with different PNG encodings) and any example links without following them. A single usable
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
      "moderation": { "status": "approved" },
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
that its destination opened. Count only photos whose approved review was
observed. Missing, pending, covered, or hidden review evidence is not enough. Exit code 1 means the selected gate is short; 2 means malformed
input. Nothing is uploaded, no retailer is contacted, and the report cannot
declare a physical pass.

PENCHANT itself is a photo-led social discovery app. Creators post objects
they own; others find and save the photos, and an optional link leaves
PENCHANT for the product's website. No checkout is part of these checks.

To distinguish repeated observations of the same photo, record a local
`"photoGroup": "photo-1"` (or `photo-2`, etc.) beside the invented
fixture label. Reuse the same group for the same picture, even if it is
displayed on different posts. If you use groups, give each counted row a
group. A group counts once; an observed optional destination can count for
that group once. Never put filenames, URLs, listing identifiers, or
account names in this field. The tool does not check the actual image
pixels in operator observation mode; old ungrouped observations continue
to check unique labels and are labeled accordingly.
