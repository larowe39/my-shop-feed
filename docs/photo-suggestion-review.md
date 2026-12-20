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
