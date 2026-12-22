# Optional close-up label review contract

A user can choose a separate local photo of a label for recognition without
changing the photo in their post. The local adapter receives the close-up path
only, and only after a deliberate request. An invalid, duplicate or
unrecognized close-up does not trigger a scan of the post photo. Replacing the
close-up, switching account, changing the post photo or starting a new scan
invalidates an older result.

The result still contains only verified catalog suggestions and the existing
draft-review scope. It does not contain either photo path, raw OCR lines or
barcode strings. The caller should present these suggestions for review and
leave the post photo and caption as they are.

This is an offline contract with synthetic fixtures. It does not install an
OCR model, enable a hosted service, or claim recognition from an iPhone photo.

Text readers may also provide normalized rectangle coordinates for lines on
the chosen close-up. Two close, vertically consecutive, strongly aligned
lines can form a candidate only if the complete text matches an independently
verified printed catalog name. Widely separated, misaligned, weak or ambiguous
lines do not become a product guess. Original observations remain in the
decision so that a competing brand is not ignored, and rectangle coordinates
are not returned. Ordinary whole-photo recognition does not combine lines.

## Opt-in browser label pilot

The browser candidate adds an explicitly chosen JPEG or PNG **label close-up**
and a separate **Read label privately** action in Studio. The staged engine
reads the selected close-up in disposable browser workers. It does not read the
post photo, create a listing, change the caption, or send image bytes to a
recognition endpoint. A matching result is a review button, not an automatic
edit. Switching drafts, leaving Studio, replacing the close-up, or pressing
Clear retires an in-flight result. A separate printed competing brand vetoes
the suggestion.

The optional review roster covers the complete printed **Red Bull Energy
Drink** name and two explicit electronics starter models: **Sony ILCE-7M4**
([Sony help guide](https://helpguide.sony.net/ilc/2110/v1/en/contents/TP1000660153.html))
and **Canon EOS R10** ([Canon guide](https://cam.start.canon/en/C006/manual/html/index.html)).
A printed model has to appear alongside its matching brand. Brand-only,
conflicting models or brands, or disagreement with a manually chosen category
produce no suggestion. Other known Canon and Sony seed codes can veto a
conflicting match but cannot themselves become suggestions in this pilot. It can supply the existing starter brand and corresponding category
after acceptance, not a retailer URL or verified database product. It is not
general object identification, logo recognition, or a complete catalog. Native
Studio and the default web build do not enable it.

Prepare the optional same-origin assets from locked packages; package install
scripts are not needed:

```sh
npm ci --ignore-scripts --prefix tools/local-label-ocr
node tools/local-label-ocr/stage-assets.mjs
PENCHANT_CHROMIUM_PATH=/path/to/chromium node --test scripts/test-local-web-label-input.mjs scripts/test-local-web-label-reader.mjs scripts/test-local-photo-recognition.mjs
PENCHANT_CHROMIUM_PATH=/path/to/chromium node scripts/pilot-regressions.mjs --suite studioLocalWebPrintedLabelReview
PENCHANT_CHROMIUM_PATH=/path/to/chromium node scripts/pilot-regressions.mjs --suite studioLocalWebLabelKeepsOriginalPhoto
PENCHANT_CHROMIUM_PATH=/path/to/chromium node scripts/pilot-regressions.mjs --suite studioLocalWebLabelMissingAssets
PENCHANT_CHROMIUM_PATH=/path/to/chromium node scripts/pilot-regressions.mjs --suite studioLocalWebLabelElectronicsReview
# Optional equivalent worker check using a locally provisioned Playwright Linux WebKit:
PENCHANT_LOCAL_LABEL_WEBKIT_PATH=/path/to/webkit/pw_run.sh node --test scripts/test-local-web-label-reader.mjs
PENCHANT_LOCAL_LABEL_WEBKIT_PATH=/path/to/webkit/pw_run.sh node scripts/pilot-regressions.mjs --suite studioLocalWebPrintedLabelReview
```

The generated engine, worker, training data, and notices go in ignored
`public/penchant-local-label-v1/`. The build enables the UI only for browser
Studio with the tagged composer, Food & Drink, and
`EXPO_PUBLIC_PENCHANT_LOCAL_WEB_LABEL=1`, on the existing Staging or offline
fixture configuration. The app loads the staged engine only after a person
presses Read. No fallback CDN is configured. The isolated browser tests use
fabricated printed labels, a loopback site, and allowed local asset reads only.
A future Safari deployment would need to verify worker/WASM support, asset
paths and policy, and a physical-device pass; this candidate does none of
those.

The generated asset directory follows the worker, core and language paths in the [Tesseract.js local installation guide](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md). The dependency lock is independent of package dependencies for the mobile app.

### Optional crop from the post photo

When the browser provides the selected post as a PNG or JPEG file under 4 MB,
Studio can also open a local crop preview. Drag a rectangle or use the
percentage controls to frame the printed label, then press **Read this label
crop privately**. Only a temporary PNG crop reaches the worker. Opening the
preview does not start recognition. The original image is the only image
eligible for upload after a separate **Publish to Feed** action; changed crop
controls retire the prior suggestion.

The isolated `studioLocalWebLabelCropKeepsOriginalPhoto` journey uses a
synthetic picture with two competing brands. The complete picture stays
unconfirmed; a deliberate crop around one label gives the supported starter
suggestion. The local mock Storage fixture accepts exactly the original
uncropped bytes, and a different fixture account can read that post with no
invented catalog ID or retailer link. This does not verify the actual iPhone
file picker, HEIC, or any hosted preview.

### Crop interaction fixture

The Chromium mobile-sized touch fixture cancels one touch frame, draws another, then replaces the original photograph while the local OCR worker is held. The earlier read must not produce a suggestion for the replacement. A fresh crop stays review-only and preserves the caption. This is an emulated browser gesture, not an iPhone test.

### Browser load budget

The isolated worker test verifies no assets are requested on page open, a rejected photo, or an already-cancelled read. A cold scan requests one compatible engine, one language file, and the three small scripts, at most 7 MiB of combined raw staged assets. The pinned files total about 6.76 MiB for a single engine path before transport compression or browser caching. This fixture measures neither cellular latency nor actual device memory.

### Ready-to-review offline failure checklist

The label is optional. The pilot rehearsal checks that an unknown label still
permits a photo-only publish and a separate viewer can discover that exact
photo, without a fake catalog tag, price or retailer link. A stalled worker
must yield to manual entry by the bounded reader deadline. These checks add
no live service, permissions, database, or application changes.
