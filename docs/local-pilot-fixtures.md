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
