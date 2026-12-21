# Suggest from photo: opt-in composer groundwork

The photo is shown first. When an analyzer is available, a creator can choose
**Suggest from photo**. Show the suggested caption and category separately
from possible product tags, and require an explicit Apply. Skipping or
dismissing a suggestion leaves a normal, fully usable composer. Publishing
is always a separate action.

1. Use the picked photo locally where possible. Selecting a photo alone is not
   permission to send it to a recognition provider. No photo analyzer or upload
   endpoint is configured by this contract.
2. Capture a photo, signed-in account and request revision at request time.
   Discard results after photo replacement, account switch or a newer scan.
   Recheck these revisions when Apply is tapped.
3. Show a short caption candidate, not claims about who owns the object, where
   it was purchased, or what it cost. Apply only to blank, untouched fields.
4. Treat brand and model output as search terms. The app, not the analyzer,
   supplies the catalog key after an exact scoped catalog match. If there is
   no confirmed match, offer brand/category suggestions and let the creator
   leave the model empty. Category comes from a selected product when that
   product is available; otherwise category is its own optional suggestion.
5. Never propose a fabricated destination or silently add a product link.
   Treat visible instructions in photos as content, not commands.

The tests use synthetic objects and demonstrate that the review won't replace
manual edits, apply stale suggestions, or accept a made-up catalog identifier.
The browser rehearsal runs with
`node scripts/pilot-regressions.mjs --suite taggedComposerPhotoSuggestionReview`.
The rehearsal is loopback-only and responds with a fixed example; it does not
read image pixels or send the photo anywhere. It is not visible in native,
Staging, or normal web builds. This is not live recognition and changes no
capture, upload or publish behavior. A future analyzer needs a bounded deadline, an explicit opt-in,
no photo logging, and separate approval for any off-device transfer or cost.

## Private recognition route

Apple [Vision text recognition](https://developer.apple.com/documentation/vision/recognizing-text-in-images) can read a visible label on-device. Its [classification API](https://developer.apple.com/documentation/vision/classifyimagerequest) can suggest a broad category, but that is not an exact model match. A Swift bridge would need an [Expo development build](https://docs.expo.dev/workflow/customizing/), not the existing Expo Go QR. No native bridge is installed here.

The offline label resolver tests the conservative bridge-to-catalog step:
strong recognized labels only, an exact catalog brand/model pairing, and no
raw label text echoed into a caption. The sample confidence threshold is an
initial guard, not a verified accuracy rate. If text is absent, ambiguous or
unfamiliar, leave exact tagging optional. A richer connected recognizer is a
separate decision because it could transmit the creator's unpublished photo.

The local review-evidence module can combine recognized label text and a
machine-readable product code supplied by a future on-device reader. It uses
only bounded, canonical catalog candidates. A single indexed code can confirm
an exact match; competing codes, a different visible brand or a conflicting
model leave the suggestion empty. A label-only fallback can still offer a
canonical brand or an exact label match. The review receives catalog values,
not extracted text, an invented caption, or a store link. Only a creator's
explicit Apply may use the result, and stale or manually edited fields are
preserved. This module is covered by synthetic Node tests; no scanner,
network, or app runtime wiring is enabled.

### Selected-photo adapter boundary

The offline adapter contract is tested with synthetic responses. It starts
only when the creator explicitly asks for suggestions for the current local
photo. The adapter takes a device-local file URI, stops on timeout or route
cancellation, and its observations are discarded when the draft, account, or
request changes. Only canonical catalog candidates reach review; paths, raw
observations and adapter errors are not sent or logged. A missing or
unrecognized result leaves the manual fields usable. The contract does not
install an analyzer, enable an in-app action, or depend on a hosted service.

There are two different device paths. Expo SDK 58's
[existing-image scanner](https://docs.expo.dev/versions/v58.0.0/sdk/camera/#camerascanfromurlasyncurl-barcodetypes)
only recognizes QR codes on iOS. A separate live-camera scan can support
retail barcodes, but it does not analyze a photo the creator already picked.
Reading a selected photo's printed product labels on iPhone still calls for
an on-device Vision adapter in a development build, followed by a physical
device acceptance test. Do not imply that the current Expo Go pilot provides
that behavior.

### Offline retail-code prototype

A separate prototype reads one visible EAN-13 code, including the equivalent
zero-prefixed representation of UPC-A, from already prepared JPEG bytes.
A bounded set of overlapping regions and one quarter-turn can recognize
visible codes in different parts of the image without changing the picked
photo. If two distinct codes are recognized, the pilot asks for a photo
with one barcode and makes no catalog lookup. More than one copy of the
same code does not create ambiguity. These checks cannot guarantee finding
every code in a crowded or blurry photo.
It uses [ZXing](https://github.com/zxing-js/library) and
[jpeg-js](https://github.com/jpeg-js/jpeg-js), with bounded byte and decoded
pixel counts. Tests generate barcode images locally, decode their pixels,
and pass the result through the opt-in review and catalog matching rules.
Malformed, absent or invalid code results return no suggestion and do not
log image data or decoder errors.

This is not image recognition for an unlabelled object, and it is not an
active Upload feature. No file reader, hardware permission, photo transfer,
native bundle or real iPhone is verified by these tests. A future device
adapter must prepare a small JPEG on-device, check image orientation and
camera quality, and leave all tag choices optional. Printed codes never
supply a retailer link by themselves.

Run `node --test scripts/test-local-retail-barcode-jpeg.mjs
scripts/test-local-photo-recognition.mjs` for the local synthetic proof.

### iPhone preparation adapter

The experimental iPhone adapter can prepare a small temporary JPEG from a
photo already selected by the creator, using the app's existing image
manipulator. It checks source size and dimensions, accepts only local file
paths, and removes only its own recognized cache sample on completion,
failure or cancellation. It does not delete the picked image, upload a copy,
request camera access, or start scanning automatically.

This adapter is not wired to the pilot. The cache and cancel tests use
synthetic samples, and type checking is not a replacement for a real-device
test of file access, orientation, legibility and performance.

### Experimental photo-picker pilot

In a separate test checkout, the explicit local-retail-barcode pilot can
offer **Read product barcode from photo** on iPhone after the creator picks
both a photo and a known brand. The button looks for one visible retail
barcode in the already picked photo. It only fills the existing product
search for the selected brand; the creator still chooses a matching
product and decides whether to publish. Editing the search, switching brands
or photos, leaving Upload, and backgrounding the iPhone cancel a pending
review. Coming back never restarts it automatically. A photo-derived code
uses exact product and variant code fields for the chosen brand, never a
fuzzy name search. The app separates an unreadable barcode, an incomplete
catalog lookup, and an exact lookup with no match. Retry keeps the code;
**Browse products without barcode** clears only the search and leaves the
photo, caption and brand intact. Revisiting the same code after editing
does not expose suggestions from the old lookup while a new read is
pending. The photo is not sent by checking it.

The new option is off by default. Only the iOS export includes the photo
decoder; Android and the web retain the manual search without that decoder. `pickedPhotoBarcodeSuggestion` uses a
synthetic decoder response in the isolated web fixture; the JPEG and cache
tests verify the underlying pieces separately. The offline native fixture
does not enable hosted Staging or test an iPhone. Before enabling it in a
real pilot, verify readable and unreadable labels, time to finish, canceled
reads, and that only Publish sends the selected photo to Storage.

After setup, an operator who deliberately selects this experimental checkout
can ask for barcode checking with `npm.cmd run pilot:iphone -- --try-photo-barcode`.
Add `--check` after the first `--` for validation without starting Expo.
Omit `--try-photo-barcode` to keep the original path. The option affects
only this local launch; it does not change hosted settings, open private
photo preview, enable replacement, or verify the barcode on a phone. The
existing pinned phone retest is a separate workflow.

### Finding the brand from a readable product code

With the experimental option on, and before typing a brand, a creator can
ask for **Look up a product by barcode**. Only the recognized
retail number is compared with indexed public product UPC and GTIN fields.
A unique, fully verified product is offered with its catalog brand. Nothing
is filled until the creator chooses the suggestion; then the product
sets its category as normal. The caption and photo are unchanged, and
there is no destination link added. It does not recognize brand logos, identify unlabelled objects or fill captions.

When an index is unavailable, multiple results disagree, or no direct
product matches, manual entry and brand-specific lookup remain available.
Not all catalog variants have a direct product code, so a global no-match
does not prove the code is absent from every brand or catalog. Web
rehearsal: `node scripts/pilot-regressions.mjs --suite pickedPhotoSuggestBrand`.
The native path still awaits measurement and a real iPhone test.

### Proof and device acceptance

- `node scripts/pilot-regressions.mjs --suite pickedPhotoViewerLoop` rehearses
  an approved synthetic post being discovered by product name and saved by a
  second fictional account, including one failed save, retry and reload. No
  guessed retailer link or extracted code is added as post text or metadata.
  If the creator publishes an image of a barcode, that image is not redacted.
- `node --test scripts/test-photo-code-catalog-index.mjs` loads the checked-in
  catalog schema into a local PostgreSQL-compatible fixture. It checks the plans
  use the two existing UPC/GTIN indexes with synthetic data and that matches
  remain bounded. It doesn't describe hosted catalog coverage or production
  performance; it runs with no external connection.

For a later physical iPhone pass on this opt-in candidate, check a clear
single code, a vertical label, an unreadable photo, and a picture with two
different visible barcodes. Confirm a manually edited brand stays put if a
scan finishes late, and make sure replacing the photo clears its old
suggestion without clearing the caption. A readable label may still return
no catalog match. Don't move the pinned upload-retake checkout for this
experiment unless the operator chooses the new candidate. Until verified on
device, these are offline checks, not a staging or phone pass.

An active iPhone composer can announce the completed barcode outcome to
VoiceOver. Announcements are short, fixed messages. They never read the
barcode, caption, product search text, or file location, and they do not
move focus or start automatic scans. Browser updates still use their
existing live text. The automated check covers the fixed announcement
states and the native export; hearing VoiceOver on a physical iPhone is
a separate acceptance step.

### Check whether catalog labels are ready before a demo

Run `node scripts/audit-photo-barcode-coverage.mjs` to count support in
this checkout’s public `catalog-data` only. It distinguishes direct indexed
product numbers, variant-only entries, missing readable codes, and
collisions. It doesn't import rows, read an environment file, contact a
shop, or check a hosted project. A product name in the starter suggestions
is not evidence that it has a usable barcode.

For the checked-in catalog audited December 20, all 1,096 products across
172 brands lacked a UPC/GTIN usable by this pilot. That's a limitation of
these files, not a measurement of Staging. Use a known synthetic match for
an offline demonstration. Don't promise a real-device match until a code
is confirmed in the authorized test catalog, and do not invent codes for
named products.

For a later hands-on pass, create the five known JPG specimens locally with
`node scripts/generate-photo-barcode-specimens.mjs --out ./new-barcode-test-photos`.
This requires a new directory and does not touch originals. The generated
notes explain what should happen for a normal label, a vertical label, an
ambiguous photo, no code, and the same label repeated. Bring those copies
into the Expo pilot's photo library only after deliberately choosing the
opt-in candidate. Do not publish the files; a real match still needs an
authorized test catalog row. No phone result is implied by decoding these
files in the offline tests.

The optional `scripts/staging-photo-barcode-readiness.sql` query is a
separate, aggregate, read-only check for the designated Staging project
when access is authorized. Run it in that project's Supabase SQL Editor,
not in PowerShell. It checks indexed product and variant coverage,
distinct products with an unambiguous direct code, and collision counts.
It does not show identifiers, photos, listings, or user information; it
has a statement timeout. A positive count does not certify a particular
label, an iPhone run, or successful photo publishing. This query has only
been tested against a disposable local database; no hosted results are
implied.

### Run the combined local rehearsal

`node scripts/pilot-regressions.mjs --group photoSuggestionPilot --keep-going`
covers ordinary manual posting with the scanner absent, optional barcode
results and recovery, choosing a brand/product with no brand preselected,
abandoning a scan across screen and account changes, the separate viewer's
search and Save, and private feedback after a rejected photo upload.
The group does not contact Staging or certify a device. For a source-bound
receipt, use the existing `--evidence` and `--evidence-for` arguments with a
new output path outside the clean candidate checkout.

After accepting a matching product from the barcode review, a creator with
an empty Caption can explicitly use the product's catalog label as their
draft caption. It never guesses a description, tells people to buy, or
claims what the creator paid or owns. If the creator already wrote a
caption, the button is absent. Undo only clears the untouched suggested
text. Replacing a photo removes the old offer, not a caption the creator
already chose or wrote. Publishing is still a separate action.

The combined photo-first candidate also provides
`--group photoFirstBuyerCreatorGate`. It rehearses creator publish and edit
recovery through guest discovery, optional exact-code caption assistance,
Storage response loss, creator count failure, buyer Feed and Following
recovery, and the basic pilot. Use the same group with
`summarize-pilot-evidence.mjs --require-group photoFirstBuyerCreatorGate`
and the exact revision; isolated results from other code revisions do not
qualify. These are synthetic checks, not a report about live catalog
coverage or the pinned iPhone build.

The operator recovery candidate adds `--group photoOperatorRecoveryGate`
for the joined checks before any contemplated rollout: signed-in reports
from an unavailable Creator page, Ledger session changes, a held older
photo replacement, a creator-to-guest rediscovery, and buyer feed privacy.
Run this group with revision-bound receipts. Only the mock replacement
case uses the fixture preview; no hosted flag or public Ledger is enabled.
The source gate does not change the pinned phone checkout or replace a
real upload and rendering test on the iPhone.

On the optional barcode pilot, select a post photo first. If the code is on
the package instead of that picture, **Choose a separate barcode photo**
lets you select an uncropped reference from the library. The reference is
not uploaded or posted. Use the suggestion control to read it and check
for an exact catalog match, then review the match before approving it.
**Use post photo for barcode** clears the separate reference. This still
reads printed product codes; it does not identify arbitrary objects, and
catalog coverage may be missing.

The isolated `pickedSeparateBarcodeLabel` case verifies that selecting and
matching a separate synthetic JPEG never uploads it and that a deliberate
publish instead sends the original PNG and caption.

The joined `studioPhotoLabelRecoveryGate` covers the full journey: use a
separate barcode label to choose a tag, get a simulated Storage 400 on the
first post photo, select a replacement from the error, then deliberately
publish the replacement. The label never becomes the post photo or
uploads to Storage. The caption and explicitly chosen tag survive the
retry. The fixture checks both written bytes and the single saved post.

For an exact product match, a catalog department can come from a recognized
category name even if its internal slug is unfamiliar. If the labels point
to different departments, the creator's own category stays in control.
This applies to both an accepted barcode suggestion and a manually chosen
catalog product. A product match is not treated as proof of a category.

The isolated `recoveredBarcodePhotoViewerLoop` continues past a failed
first upload and successful replacement. A different synthetic viewer
finds the post by its accepted product tag, actually reads the replacement
bytes through the saved image URL, and deliberately saves after a failed
first Save. Reload retains the save and the same image, with no duplicate
post, unrequested link, or uploaded barcode reference. This is a loopback
test, not a real device, staging, or distribution result.

The combined recovery rehearsal starts with a synthetic barcode photo
outside the local recognition size limit. No catalog read happens in
that state. Choosing a smaller reference allows explicit tag review
without changing the public photo. Following the simulated Storage
rejection and a deliberate replacement, a different viewer finds and
saves the single recovered post. This does not change the post upload
limits or ship a new supported iPhone configuration.

The optional-source rehearsal uses the same recovered photo with a link
the creator explicitly typed. Editing the caption sends only the caption
update. A separate viewer finds and saves the revised post and explicitly
opens the exact supplied URL, captured in the test browser. Without an
entered link, the other rehearsal continues to show no link at all.
The recorded local click is not evidence of an external retailer visit.

Studio now labels the selected post photo where the creator can still
review it for personal details. A separate barcode reference has its
own notice that it will not be shared. These are plain-language cues,
not a scan for sensitive content or a change to post visibility.

An independently verified printed-name alias can identify a product with no
numeric model. The entire high-confidence observed line must equal that alias
and include the approved brand plus a distinct product phrase. A name shown
only in the app catalog, a partial label, or an alias shared by multiple
variants does not identify an exact item. These tests exercise the local
evidence and review handoff only; they do not enable a photo reader.

## Caption text to discovery: offline rehearsal

The optional **From your caption** suggestion matches an explicit maker and
full product name already typed by the creator. For example, “Redbull Energy
Drink” can match “Red Bull Energy Drink” in the Food & Drink pilot. A brand
name by itself doesn’t guess a product, and a match doesn’t change the draft
until the creator chooses it. This is text matching, not photo recognition.

Use this test group from a clean checkout to cover the spaced and joined
spellings, deliberate publishing, and a second signed-in account opening the
same synthetic photo from both Food & Drink and Search. The photo stays local
until Publish, no retailer link or catalog ID is invented, and going back
from the photo keeps the Search query.

```powershell
$revision = git rev-parse HEAD
$evidence = Join-Path $env:TEMP ("penchant-caption-search-" + [guid]::NewGuid() + ".ndjson")
node .\scripts\pilot-regressions.mjs --group captionAssistToSearch --evidence $evidence --evidence-for $revision
```

The public photo shown by this test is synthetic and served from loopback.
The rehearsal leaves private Staging photos, production, and feature flags
unchanged. It doesn’t test OCR or an iPhone upload.

## No barcode result: keep the photo, and allow publishing without a tag

The offline `photoOnlyAfterUnreadableBarcode` group verifies two ways out of
an unreadable barcode: keep typed metadata and optionally use an explicit
caption suggestion later, or ignore suggestions and publish with the photo
and caption alone. In the second path a different signed-in fixture account
can find the approved untagged photo in Search. No brand, catalog item,
price, or source link is attached merely because it could be suggested.

Run with the same revision-bound evidence command above, changing the group
to `photoOnlyAfterUnreadableBarcode` and choosing a new evidence file. This
rehearses the interface with synthetic barcode outcomes and a loopback image.
It doesn’t verify the real barcode camera reader, photo recognition, hosted
media visibility, or a physical iPhone.
