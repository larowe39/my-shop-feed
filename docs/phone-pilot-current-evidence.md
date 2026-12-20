# PENCHANT: next iPhone check and what is already verified

PENCHANT is for sharing and discovering photos of things people own.
An external product link is optional. There is no checkout in this pilot.

## Use the exact retest checkout, not the newest branch

The designated Expo Go retest is [`6f206b48b2309bef522efab4751a15305b0e4aa2`](https://github.com/larowe39/my-shop-feed/commit/6f206b48b2309bef522efab4751a15305b0e4aa2)
on `dot/penchant-iphone-photo-upload-transport`. That designation has
not changed. Do not switch the test to a later branch just because an
offline check passed.

On the authorized Staging PC, in the intended checkout:

```powershell
git rev-parse HEAD
git status --porcelain
npm.cmd run pilot:iphone -- --check
```

Compare the full commit above, expect no changed tracked or untracked
files, and stop if the checkout or project is not the approved one.
The check validates local setup; it does not log in, verify Staging
permissions, start Metro, or test the phone. When authorized and
the checks agree, start the unchanged Expo Go command
`npm.cmd run pilot:iphone` and scan its QR. A QR scan only opens the app.

Leave private-photo preview, replacement, account deletion and Ledger
in their already approved states. Do not turn on a flag to get a pass.
Use a disposable Staging creator and a synthetic sample photo. Do not
paste account IDs, storage paths, original photos, keys or full logs
into a report.

## What to verify in order

1. Sign in and open Upload. Confirm the selected photo and caption are
   what will be shared. Test a plain photo without brand, price or link.
2. On the reported publish failure, preserve the draft. Record the
   short message, the observed status if available and approximate time.
   An upload failure is separate from a post with uncertain confirmation.
   Use [photo upload triage](staging-photo-upload-triage.md); do not
   retry an unconfirmed post without first checking for it.
3. After a confirmed write, independently verify that a permitted viewer
   sees the actual photo. Verify a deliberate Save survives reopening.
   A write confirmation alone is not proof a second account can see it.
4. If a synthetic source link is deliberately supplied, verify it opens
   only on explicit action. A local click is not a confirmed retailer visit.

## Evidence already available

| Exact evidence | What it means |
| --- | --- |
| [Earlier iPhone buyer check](https://github.com/larowe39/my-shop-feed/commit/e6e7938758f7fd045e125b406fa4bb36748b18ec) | The returning synthetic buyer signed in, saved, reopened, removed/undid a save, and opened the synthetic link. This did not verify the later photo upload fix. |
| [Integrated photo recovery](https://github.com/larowe39/my-shop-feed/commit/d3bb9e499e3a9bc2d2d86d10bf07eef2a5c11f5f) | Isolated browser tests preserved the draft after rejected Storage, kept a barcode reference out of the public post, and proved the replacement appeared for a different viewer. Both platforms exported offline. |
| [Optional source link](https://github.com/larowe39/my-shop-feed/commit/c8d14d7f28c84decb11c0c9860834c8cfac11b65) | An isolated viewer saw an explicitly supplied link exactly as entered after a caption edit. With no supplied link, none appeared. Both platforms exported offline. |
| [Photo-only post and category edits](https://github.com/larowe39/my-shop-feed/commit/726a2e8f89cff9e434f9e6c70966e5906ab1dc81) | A synthetic unlisted post remained findable by caption after optional category edits, and its Save persisted. Both platforms exported offline. |
| [Private Ledger report](https://github.com/larowe39/my-shop-feed/commit/9cd4a3e5c80499107424782e6a1686e0ce9eb9d1) | A disposable database produced count-only reports from complete windows; no real feedback was read. |

The later candidates are not physical iPhone, hosted Staging, production,
TestFlight or release evidence. A barcode match is a local pilot over a
visible code, not recognition of arbitrary items. Do not infer catalog
coverage or change the retest from this document.
