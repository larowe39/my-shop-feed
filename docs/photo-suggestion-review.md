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
