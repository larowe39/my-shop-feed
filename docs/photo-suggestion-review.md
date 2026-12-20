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
