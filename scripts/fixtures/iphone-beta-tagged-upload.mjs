import assert from "node:assert/strict";
import { replacementJpeg } from "./staging-photo-replacement-jpeg.mjs";
import { summarizeLedger } from "../summarize-feedback-ledger.mjs";
import { reportStarterCatalogCheckProblem, reportUnavailableProposedProductTag } from "./invite-ledger-recovery.mjs";
import { commerceBuyerEmail, commerceBuyerId, commerceCreatorId, fixtureAvatarPng, productId, testerEmail, testerPassword } from "./iphone-beta-backend.mjs";

const makeId = (suffix) => "00000000-0000-4000-8000-" + suffix.padStart(12, "0");
export const taggedPhotoDiscoveryFixtureId = makeId("8301");
const moto = { id: makeId("8101"), slug: "fixture-moto", name: "Fixture Moto" };
const accented = { id: makeId("8109"), slug: "cafe-elan", name: "Café Élan" };
const audio = { id: makeId("8102"), slug: "fixture-audio", name: "Fixture Audio" };
const nike = { id: makeId("8103"), slug: "nike", name: "Nike" };
const item = (brand, suffix, name, slug, category) => ({
  id: makeId(suffix), brand_id: brand.id, name, model_number: null,
  catalog_subcategories: { catalog_categories: { slug, name: category } },
});
const motoProduct = item(moto, "8200", "Fixture Trail Bike", "automotive", "Automotive");
const accentedProduct = item(accented, "8209", "Fixture Élan Speakers", "electronics", "Electronics");
const audioProduct = item(audio, "8201", "Fixture Desk Speakers", "electronics", "Electronics");
const manualNameMatch = item(audio, "8201", audioProduct.name, "taxon-042", "Electronics");
const unclassifiedProduct = {
  ...item(audio, "8203", "Fixture Turntable", "electronics", "Outdoors"),
  catalog_product_families: { catalog_subcategories: audioProduct.catalog_subcategories },
};
const nikeProduct = item(nike, "8202", "Air Max 1", "shoes", "Shoes");
const codeProduct = item(audio, "8220", "Fixture Barcode Speakers", "electronics", "Electronics");
const variantCodeProduct = item(audio, "8221", "Fixture Barcode Amplifier", "electronics", "Electronics");
export const taggedBrowseProductFixtureId = codeProduct.id;
export const taggedBrowseSiblingFixtureId = makeId("8358");
export const taggedBrowseNextFixtureId = makeId("8365");

export async function exerciseTaggedComposer({ page, origin, mode }) {
  const touchRecovery = mode === "photo-barcode-label-retry-size-touch";
  const touchSource = process.env.PENCHANT_SMOKE_STUDIO_TOUCH_SOURCE === "1";
  const searchAfterRemovingHistory = process.env.PENCHANT_SMOKE_STUDIO_SEARCH_AFTER_CLEAR === "1";
  const searchCatalogPartial = process.env.PENCHANT_SMOKE_STUDIO_SEARCH_CATALOG_PARTIAL === "1";
  let viewerCatalogPhase = "creator";
  assert.ok(!searchAfterRemovingHistory || touchSource);
  const detachTag = process.env.PENCHANT_SMOKE_STUDIO_DETACH_TAG === "1";
  const tagChangesDuringSave = process.env.PENCHANT_SMOKE_STUDIO_TAG_CHANGES === "1";
  const nextVariantId = makeId("8249");
  assert.ok(!tagChangesDuringSave || detachTag);
  const tagOnlyReceipt = process.env.PENCHANT_SMOKE_STUDIO_TAG_ONLY_RECEIPT;
  assert.ok(!tagOnlyReceipt || (detachTag && !tagChangesDuringSave && ["before", "after"].includes(tagOnlyReceipt)));
  const correctedBrand = "Different Workshop Maker";
  const joinedDiscovery = detachTag && searchCatalogPartial;
  const knownAlias = joinedDiscovery ? "Echo Fluxstone" : "Workshop Echo";
  const stillTaggedCaption = "Another approved workshop photo";
  const touchCaption = process.env.PENCHANT_SMOKE_STUDIO_TOUCH_CAPTION_TAG === "1";
  assert.ok(!touchCaption || mode === "caption-tag");
  const useTouch = touchRecovery || touchSource || touchCaption;
  const sourceRecovery = process.env.PENCHANT_SMOKE_STUDIO_SOURCE_RECOVERY;
  assert.ok(!sourceRecovery || (mode === "unlisted-photo-only-viewer" && ["remove", "correct"].includes(sourceRecovery)));
  const correctedSource = sourceRecovery === "correct";
  await page.setViewportSize(useTouch ? { width: 320, height: 540 } : { width: 390, height: 670 });
  const activate = (control) => useTouch ? control.tap() : control.press("Enter");
  const nestedStarter = mode === "nested-starter";
  const captionTag = mode === "caption-tag";
  const starterReview = process.env.PENCHANT_SMOKE_STUDIO_STARTER_CATALOG_REVIEW === "1";
  const starterReviewFeedback = process.env.PENCHANT_SMOKE_STUDIO_STARTER_REVIEW_FEEDBACK === "1";
  assert.ok(!starterReviewFeedback || starterReview);
  const starterRetirement = process.env.PENCHANT_SMOKE_STUDIO_STARTER_RETIREMENT === "1";
  const starterReviewFocus = process.env.PENCHANT_SMOKE_STUDIO_STARTER_REVIEW_FOCUS === "1";
  assert.ok(!starterReviewFocus || starterReview);
  assert.ok(!starterRetirement || starterReview);
  const starterReviewCap = process.env.PENCHANT_SMOKE_STUDIO_STARTER_REVIEW_CAP === "1";
  const cappedReviewViewer = process.env.PENCHANT_SMOKE_STUDIO_STARTER_CAPPED_VIEWER === "1";
  assert.ok(!cappedReviewViewer || starterReviewCap);
  const cappedOptionalSource = process.env.PENCHANT_SMOKE_STUDIO_STARTER_CAPPED_SOURCE === "1";
  assert.ok(!cappedOptionalSource || cappedReviewViewer);
  const withdrawCappedSource = process.env.PENCHANT_SMOKE_STUDIO_STARTER_WITHDRAW_SOURCE === "1";
  assert.ok(!withdrawCappedSource || cappedOptionalSource);
  let sourceWithdrawals = 0;
  let starterIndex = starterReviewCap ? "capped" : "partial";
  assert.ok(!starterReviewCap || starterReview);
  assert.ok(!starterReview || captionTag);
  const starter = mode === "starter" || nestedStarter || captionTag;
  const starterBrand = nestedStarter ? "Hoka" : "Nike";
  const lookup = mode === "lookup";
  const progressive = process.env.PENCHANT_SMOKE_CATALOG_PROGRESSIVE_OPTIONS === "1";
  const progressiveKeyboard = process.env.PENCHANT_SMOKE_CATALOG_PROGRESSIVE_KEYBOARD === "1";
  assert.ok(!progressive || lookup);
  assert.ok(!progressiveKeyboard || progressive);
  let brandSeen, productSeen, releaseBrand, releaseProduct;
  const pendingBrand = new Promise((resolve) => { brandSeen = resolve; });
  const heldBrand = new Promise((resolve) => { releaseBrand = resolve; });
  const pendingProduct = new Promise((resolve) => { productSeen = resolve; });
  const heldProduct = new Promise((resolve) => { releaseProduct = resolve; });
  const partialWithMatches = process.env.PENCHANT_SMOKE_CATALOG_PARTIAL_WITH_MATCHES === "1";
  assert.ok(!partialWithMatches || lookup);
  let partialBrandWithMatches = partialWithMatches;
  let partialProductWithMatches = partialWithMatches;
  const photoBarcode = mode === "photo-barcode";
  const linkedRecovery = mode === "photo-barcode-label-retry-source";
  const inspectTaggedProduct = process.env.PENCHANT_SMOKE_TAGGED_PRODUCT_DISCLOSURE === "1";
  const coverTaggedPhoto = process.env.PENCHANT_SMOKE_TAGGED_PRODUCT_COVER === "1";
  assert.ok(!coverTaggedPhoto || inspectTaggedProduct);
  assert.ok(!inspectTaggedProduct || linkedRecovery);
  const photoStoryFirst = process.env.PENCHANT_SMOKE_PHOTO_STORY_FIRST === "1";
  assert.ok(!photoStoryFirst || linkedRecovery);
  const fullPhotoFrame = process.env.PENCHANT_SMOKE_FULL_POST_PHOTO === "1";
  assert.ok(!fullPhotoFrame || linkedRecovery);
  const browseTaggedPhotos = process.env.PENCHANT_SMOKE_TAGGED_PRODUCT_BROWSE === "1";
  const adjacentTagPhotos = process.env.PENCHANT_SMOKE_ADJACENT_TAG_PHOTOS === "1";
  assert.ok(!adjacentTagPhotos || browseTaggedPhotos);
  const tagKeyboard = process.env.PENCHANT_SMOKE_TAGGED_ADJACENT_KEYBOARD === "1";
  assert.ok(!tagKeyboard || adjacentTagPhotos);
  const guestTagTravel = process.env.PENCHANT_SMOKE_GUEST_TAG_RETURN === "1";
  assert.ok(!guestTagTravel || adjacentTagPhotos);
  const anotherTagPhotoId = taggedBrowseNextFixtureId;
  const guestTagCollect = process.env.PENCHANT_SMOKE_GUEST_TAG_COLLECT === "1";
  assert.ok(!guestTagCollect || guestTagTravel);
  const blockedTagReturn = process.env.PENCHANT_SMOKE_GUEST_TAG_RETURN_BLOCKED === "1";
  assert.ok(!blockedTagReturn || guestTagTravel);
  const onboardingTagReturn = process.env.PENCHANT_SMOKE_GUEST_TAG_ONBOARDING === "1";
  assert.ok(!onboardingTagReturn || guestTagTravel);
  const sourceTagReturn = process.env.PENCHANT_SMOKE_GUEST_TAG_SOURCE;
  assert.ok(!sourceTagReturn || (guestTagTravel && ["changed", "removed", "guest"].includes(sourceTagReturn)));
  const oldGallerySource = "https://old-gallery-source.example.invalid/item?variant=a";
  const newGallerySource = "https://new-gallery-source.example.invalid/item?variant=b";
  let gallerySource = sourceTagReturn ? oldGallerySource : null;
  let sourceAttemptCount = 0;
  const sourceLedgerAccountBoundary = process.env.PENCHANT_SMOKE_GALLERY_SOURCE_LEDGER === "failed-switch";
  const sourceFailureLedger = process.env.PENCHANT_SMOKE_GALLERY_SOURCE_LEDGER === "failed" || sourceLedgerAccountBoundary;
  const sourceLedger = process.env.PENCHANT_SMOKE_GALLERY_SOURCE_LEDGER === "1" || sourceFailureLedger;
  assert.ok(!sourceLedger || sourceTagReturn === (sourceFailureLedger ? "changed" : "removed"));
  const sourceLedgerRequest = makeId("8617");
  const sourceFeedback = sourceFailureLedger ? "The optional source link did not open. This is synthetic feedback."
    : "The optional source link was missing here. This is synthetic feedback.";
  let sourceLedgerMints = 0;
  const sourceLedgerResponses = [];

  const anotherTagPhotoName = "Another exact-tag post after the first";
  const sparseTagGallery = process.env.PENCHANT_SMOKE_SPARSE_TAG_GALLERY === "1";
  assert.ok(!sparseTagGallery || browseTaggedPhotos);
  const galleryToPrivateList = process.env.PENCHANT_SMOKE_GALLERY_TO_PRIVATE_LIST === "1";
  assert.ok(!galleryToPrivateList || sparseTagGallery);
  assert.ok(!browseTaggedPhotos || inspectTaggedProduct);
  const tagCreatorBoundary = process.env.PENCHANT_SMOKE_TAGGED_CREATOR_BOUNDARY === "1";
  assert.ok(!tagCreatorBoundary || browseTaggedPhotos);
  const secondTagCreator = makeId("8380");
  const blockedTagCreator = makeId("8381");
  const blockedName = "A same-tag photo from a blocked creator";
  const blockedImage = origin + "/fixture-tagged-blocked-creator.png";
  let tagBlockLookupFails = false;
  let buyerTagBlockReads = 0;
  let blockedPhotoReads = 0;
  const siblingName = "Another creator’s exact tagged photo";
  const differentName = "Similar caption with a different tag";
  const coveredName = "Tagged photo held for review";
  const pendingName = "Tagged photo pending approval";
  const protectedName = "Tagged photo in protected preview";
  let productDetailReads = 0;
  let detailEntered, releaseDetail;
  const awaitingDetail = new Promise((resolve) => { detailEntered = resolve; });
  const heldDetail = new Promise((resolve) => { releaseDetail = resolve; });
  const previewDraft = process.env.PENCHANT_SMOKE_STUDIO_PREVIEW_DRAFT === "1";
  assert.ok(!previewDraft || linkedRecovery || (mode === "unlisted-photo-category-viewer" && process.env.PENCHANT_SMOKE_STUDIO_ATTACH_LATER === "direct"));
  assert.ok(!touchSource || (linkedRecovery && !sourceRecovery));
  assert.ok(!detachTag || (linkedRecovery && !touchSource));
  const editSource = process.env.PENCHANT_SMOKE_STUDIO_EDIT_SOURCE;
  assert.ok(!editSource || (linkedRecovery && ["keep", "remove"].includes(editSource)));
  const removePublishedSource = editSource === "remove";
  const sizeRecovery = mode === "photo-barcode-label-retry-size-viewer" || touchRecovery;
  const makeWebJpegCopy = process.env.PENCHANT_SMOKE_STUDIO_SMALLER_LOCAL_JPEG === "1";
  assert.ok(!makeWebJpegCopy || (sizeRecovery && !touchRecovery));
  let originalSizeFixture;
  let preparedJpegBytes;
  const recoveredViewer = mode === "photo-barcode-label-retry-viewer" || linkedRecovery || sizeRecovery;
  const intendedSource = "https://studio-fixture-source.example.invalid/workbench?model=dx-42&finish=warm";
  const revisedCaption = "The workbench speaker after the photo retry.";
  const codeDiscovery = mode === "photo-barcode-viewer" || recoveredViewer;
  const attachLater = process.env.PENCHANT_SMOKE_STUDIO_ATTACH_LATER;
  const partialEditWithMatches = process.env.PENCHANT_SMOKE_PARTIAL_CATALOG_EDIT_MATCHES === "1";
  assert.ok(!partialEditWithMatches || attachLater === "direct");
  const reportRetiredTag = process.env.PENCHANT_SMOKE_STUDIO_RETIRED_TAG_LEDGER === "1";
  assert.ok(!reportRetiredTag || attachLater === "retired");
  assert.ok(!attachLater || (mode === "unlisted-photo-category-viewer" && ["direct", "lost-ack", "retired"].includes(attachLater)));
  const unlistedCategoryEdits = mode === "unlisted-photo-category-viewer" && !attachLater;
  const photoOnly = ["unlisted-photo-only-viewer", "unlisted-photo-category-viewer"].includes(mode);
  const ambiguousCaption = process.env.PENCHANT_SMOKE_STUDIO_AMBIGUOUS_CAPTION === "1";
  assert.ok(!ambiguousCaption || photoOnly);
  const reportCatalogGap = process.env.PENCHANT_SMOKE_STUDIO_CATALOG_GAP_LEDGER === "1";
  assert.ok(!reportCatalogGap || mode === "unlisted-photo-only-viewer");
  const retiredTagViewerFlow = process.env.PENCHANT_SMOKE_STUDIO_RETIRED_TAG_VIEWER === "1";
  const partialCatalogGap = retiredTagViewerFlow ||
    (reportCatalogGap && process.env.PENCHANT_SMOKE_CATALOG_GAP_PARTIAL === "1");
  let brandGapUnavailable = reportCatalogGap || retiredTagViewerFlow;
  let partialProductRead = false;
  let productGap = false;
  const viewerDiscovery = codeDiscovery || photoOnly || cappedReviewViewer;
  const separateLabelBoundary = mode === "separate-label-session-boundary";
  const photoScanBoundary = mode === "photo-scan-boundary" || separateLabelBoundary;
  const labelRetry = mode === "photo-barcode-label-retry" || recoveredViewer;
  const photoLabel = mode === "photo-barcode-label" || labelRetry;
  // A distinct valid JPEG for the replacement; its comment is synthetic.
  const replacementHero = Buffer.concat([
    replacementJpeg.subarray(0, 2), Buffer.from([0xff, 0xfe, 0, 4, 0x48, 0x49]), replacementJpeg.subarray(2),
  ]);
  const photoBrand = mode === "photo-barcode-brand" || photoLabel || codeDiscovery || photoScanBoundary;
  const barcodeLookup = mode === "barcode-lookup" || photoBarcode;
  const accentProduct = mode === "accented-product";
  const accentBrand = mode === "accented-brand" || accentProduct;
  const changeBrand = mode === "brand-change";
  const slowCatalog = mode === "slow-catalog";
  const manualCategory = mode === "manual-category";
  const reportRejectedPhoto = mode === "discovery-retry-ledger";
  const rejectedTag = process.env.PENCHANT_SMOKE_STUDIO_REJECTED_TAG;
  const verifyDefinitiveMarker = process.env.PENCHANT_SMOKE_PROBE_DEFINITE_TAG_MARKER === "1";
  const publishMarker = "penchant.publish-review.v1." + commerceCreatorId;
  assert.ok(!verifyDefinitiveMarker || rejectedTag === "retired");
  assert.ok(!rejectedTag || (mode === "catalog" && ["retired", "other"].includes(rejectedTag)) ||
    (starterRetirement && rejectedTag === "retired"));
  assert.ok(!retiredTagViewerFlow || rejectedTag === "retired");

  const storageRejectsFirst = mode === "discovery-retry" || reportRejectedPhoto || labelRetry;
  const discovery = mode === "discovery" || (storageRejectsFirst && !labelRetry) || viewerDiscovery || retiredTagViewerFlow;
  const taggedPostId = discovery ? taggedPhotoDiscoveryFixtureId : productId;
  const approvedPhoto = origin + "/fixture-tagged-catalog-photo.png";
  const fallback = mode === "fallback" || starter;
  const lookupProduct = { ...audioProduct, model_number: "DX-42" };
  const laterProduct = { ...lookupProduct, id: makeId("8236"), name: "Fixture Audio Companion" };
  const at = (pathname) => (url) => url.origin === origin && url.pathname === pathname;
  if (sourceLedger) {
    await page.route(at("/rest/v1/rpc/new_ledger_request_id"), (route) => {
      sourceLedgerMints++;
      return route.fulfill({ status: 200, json: sourceLedgerRequest });
    });
    await page.route(at("/rest/v1/rpc/accept_ledger_feedback"), (route) => {
      const payload = route.request().postDataJSON();
      assert.deepEqual(payload, { p_request_id: sourceLedgerRequest, p_surface: "photo",
        p_kind: "blocked", p_body: sourceFeedback });
      sourceLedgerResponses.push({ id: payload.p_request_id, surface: payload.p_surface,
        kind: payload.p_kind, body: payload.p_body, created_at: "2026-12-20T20:00:00Z" });
      return route.fulfill({ status: 200, json: true });
    });
  }
  if (sourceTagReturn) {
    // Record the destination in the fixture rather than opening any external website.
    await page.addInitScript(() => {
      window.galleryOpenedUrls = [];
      window.open = (url) => {
        window.galleryOpenedUrls.push(String(url));
        if (window.fixtureFailGallerySource) throw new Error("Synthetic source launch failure");
        return null;
      };
    });
    await page.route(at("/rest/v1/user_events"), (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.fallback();
      const payload = request.postDataJSON();
      if (payload.event_type !== "shop_click" || payload.product_id !== anotherTagPhotoId) return route.fallback();
      ++sourceAttemptCount;
      return route.fulfill({ status: 201, json: [] });
    });
  }
  let skipAttempts = 0;
  if (onboardingTagReturn) {
    const isBuyerRead = (request) => request.method() === "GET" &&
      new URL(request.url()).searchParams.get("user_id") === "eq." + commerceBuyerId;
    await page.route(at("/rest/v1/user_profiles"), (route) =>
      isBuyerRead(route.request()) && new URL(route.request().url()).searchParams.get("select") === "taste_onboarding_version"
        ? route.fulfill({ status: 200, json: [{ taste_onboarding_version: 1 }] }) : route.fallback());
    await page.route(at("/rest/v1/user_taste_onboarding"), (route) =>
      isBuyerRead(route.request()) ? route.fulfill({ status: 200,
        json: skipAttempts === 2 ? [{ user_id: commerceBuyerId, version: 1, status: "completed" }] : [] })
        : route.fallback());
    await page.route(at("/rest/v1/rpc/skip_taste_setup"), (route) => {
      assert.equal(route.request().method(), "POST");
      return ++skipAttempts === 1
        ? route.fulfill({ status: 503, json: { message: "Synthetic skip failure" } })
        : route.fulfill({ status: 200, json: true });
    });
  }
  if (tagCreatorBoundary || blockedTagReturn) {
    await page.route(at("/rest/v1/seller_blocks"), (route) => {
      const request = route.request();
      if (request.method() !== "GET" || new URL(request.url()).searchParams.get("viewer_id") !== "eq." + commerceBuyerId) {
        return route.fallback();
      }
      buyerTagBlockReads++;
      return tagBlockLookupFails
        ? route.fulfill({ status: 503, json: { message: "Synthetic viewer block check unavailable" } })
        : route.fulfill({ status: 200, json: [{ seller_id: blockedTagCreator }] });
    });
    await page.route(blockedImage, (route) => {
      blockedPhotoReads++;
      return route.fulfill({ status: 200, body: fixtureAvatarPng, contentType: "image/png" });
    });
  }
  let motoRequested, releaseMoto;
  const motoEntered = new Promise((resolve) => { motoRequested = resolve; });
  const motoHeld = new Promise((resolve) => { releaseMoto = resolve; });
  let aliasRequested, releaseAlias, nikeRequested, releaseNike;
  const aliasEntered = new Promise((resolve) => { aliasRequested = resolve; });
  const aliasHeld = new Promise((resolve) => { releaseAlias = resolve; });
  const nikeEntered = new Promise((resolve) => { nikeRequested = resolve; });
  const nikeHeld = new Promise((resolve) => { releaseNike = resolve; });
  const productReads = [];
  const slugReads = [];
  const productSlugReads = [];
  const postBodies = [];
  const barcodeReads = [];
  const unscopedReads = [];
  let photoCatalogPhase = photoScanBoundary || photoLabel ? "matches" : "partial", releaseIndex, indexEntered;
  const indexHeld = new Promise((resolve) => { releaseIndex = resolve; });
  const indexStarted = new Promise((resolve) => { indexEntered = resolve; });
  let barcodeCatalog = "matches";
  let releaseRescan;
  const rescanHeld = new Promise((resolve) => { releaseRescan = resolve; });
  const photoPaths = [];
  let savedPost;
  let uploadedReplacement;
  let publishedPhotoReads = 0;
  let captionEdits = 0;
  let attachedTags = 0;
  let retiredTagRejected = false;
  const captionAfterTagRetires = "Revised caption for the same workshop photo.";
  let staleTagWrites = 0;
  let lostTagReceipts = 0;
  let categoryEdits = 0;
  let optionalCatalogReads = 0;
  let uploads = 0;
  await page.route(at("/rest/v1/catalog_brands"), (route) => {
    optionalCatalogReads++;
    if (brandGapUnavailable) return route.fulfill({ status: 503, json: { message: "Synthetic brand lookup unavailable" } });
    const { searchParams } = new URL(route.request().url());
    const slugQuery = searchParams.get("slug") ?? "";
    if (slugQuery.startsWith("like.")) {
      slugReads.push(slugQuery);
      assert.equal(searchParams.get("limit"), "8");
      if ((partialBrandWithMatches || partialEditWithMatches) && slugQuery.includes("fixture-audio")) {
        return route.fulfill({ status: 503, json: { message: "Synthetic secondary brand index unavailable" } });
      }
      if (fallback) return route.fulfill({ status: 503, json: { message: "Fixture slug index unavailable" } });
      return route.fulfill({ status: 200, json: accentBrand ? [accented, moto] : [] });
    }
    if ((slowCatalog || starterReview) && searchParams.get("slug") === "eq.nike") {
      return route.fulfill({ status: 200, json: [nike] });
    }
    if (starter && searchParams.has("slug")) {
      assert.equal(searchParams.get("slug"), "eq." + starterBrand.toLowerCase());
    } else {
      assert.match(searchParams.get("name") ?? "", /^ilike\./);
    }
    if (fallback) return route.fulfill({ status: 503, json: { message: "Fixture brands unavailable" } });
    const term = searchParams.get("name")?.toLowerCase() ?? "";
    return route.fulfill({ status: 200, json: (slowCatalog ? [moto, audio, nike] : [moto, audio]).filter((brand) =>
      term.includes(brand.name.toLowerCase())) });
  });
  await page.route(at("/rest/v1/catalog_aliases"), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (brandGapUnavailable && !partialCatalogGap && query.get("entity_type") === "eq.brand") {
      return route.fulfill({ status: 503, json: { message: "Synthetic brand alias lookup unavailable" } });
    }
    if (searchCatalogPartial && viewerCatalogPhase !== "creator" &&
        query.get("entity_type") === "eq.product" && query.has("entity_id")) {
      return route.fulfill({ status: viewerCatalogPhase === "missing" ? 503 : 200,
        json: viewerCatalogPhase === "missing" ? { message: "Synthetic aliases unavailable" }
          : [{ entity_id: codeProduct.id, alias: knownAlias }] });
    }
    if (slowCatalog && query.get("entity_type") === "eq.brand" && query.get("normalized_alias") === "eq.fixture audio") {
      aliasRequested();
      await aliasHeld;
      return route.fulfill({ status: 200, json: [] }).catch(() => {});
    }
    if (progressive && query.get("entity_type") === "eq.brand" && query.get("normalized_alias") === "eq.fixture audio") {
      brandSeen();
      await heldBrand;
      return route.fulfill({ status: 200, json: [] }).catch(() => {});
    }
    if (starterReview && query.get("entity_type") === "eq.product" &&
        query.get("normalized_alias") === "eq.air max 1") return route.fulfill({ status: 200, json: [] });
    const alias = lookup && query.get("entity_type") === "eq.product" && query.get("normalized_alias") === "eq.bench audio";
    return route.fulfill({ status: fallback ? 503 : 200,
      json: fallback ? { message: "Fixture aliases unavailable" }
        : alias ? [{ entity_id: audioProduct.id }, { entity_id: motoProduct.id }] : [] });
  });
  if (photoBrand) await page.route(at("/rest/v1/catalog_product_variants"), () => {
    assert.fail("barcode matching without a brand must use only indexed product fields");
  });
  if (barcodeLookup) await page.route(at("/rest/v1/catalog_product_variants"), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    assert.equal(query.get("catalog_products.brand_id"), "eq." + audio.id);
    const code = query.get("gtin") ?? query.get("upc");
    assert.match(code ?? "", /00012345678905/);
    if (barcodeCatalog === "held") await rescanHeld;
    barcodeReads.push("variant");
    if (barcodeCatalog === "partial" || (barcodeCatalog === "matches-partial" && query.has("upc"))) {
      return route.fulfill({ status: 503, json: { message: "Fixture variant catalog unavailable" } });
    }
    if (barcodeCatalog === "empty") return route.fulfill({ status: 200, json: [] });
    return route.fulfill({ status: 200, json: [
      { product_id: variantCodeProduct.id, catalog_products: { brand_id: audio.id } },
      { product_id: motoProduct.id, catalog_products: { brand_id: moto.id } },
    ] });
  });
  await page.route(at("/rest/v1/catalog_products"), async (route) => {
    optionalCatalogReads++;
    const query = new URL(route.request().url()).searchParams;
    const id = query.get("brand_id");
    if (productGap && id === "eq." + audio.id) {
      if (partialProductRead && query.has("name")) {
        return route.fulfill({ status: 503, json: { message: "Synthetic product name lookup unavailable" } });
      }
      return route.fulfill({ status: 200, json: [] });
    }
    if (inspectTaggedProduct && query.get("id") === "eq." + codeProduct.id) {
      assert.equal(query.get("select"), "id,name,model_number");
      assert.equal(query.get("limit"), "1");
      assert.equal(query.has("brand_id"), false);
      productDetailReads++;
      if (productDetailReads === 1) {
        return route.fulfill({ status: 200, json: [{ id: motoProduct.id, name: "Unrelated fixture label", model_number: "Wrong model" }] });
      }
      if (productDetailReads === 2) { detailEntered(); await heldDetail; }
      return route.fulfill({ status: 200, json: [{ id: codeProduct.id, name: codeProduct.name,
        model_number: productDetailReads === 2 ? "Late Label" : productDetailReads === 4 && coverTaggedPhoto ? "S-43" : "S-42" }] }).catch(() => {});
    }
    if (photoBrand && !id && (query.has("gtin") || query.has("upc"))) {
      const index = query.has("gtin") ? "gtin" : "upc";
      assert.match(query.get(index) ?? "", /^in\.\(012345678905,00012345678905,0012345678905\)$/);
      assert.equal(query.get("limit"), "4");
      assert.equal(query.has("name") || query.has("model_number") || query.has("slug"), false);
      const scanned = labelRetry ? item(audio, "8220", codeProduct.name, "taxon-042", "Electronics") : codeProduct;
      const canonical = { ...scanned, [index]: "012345678905", catalog_brands: audio };
      unscopedReads.push(index);
      if (photoCatalogPhase === "partial" && index === "upc") {
        return route.fulfill({ status: 503, json: { message: "Synthetic index unavailable" } });
      }
      if (photoCatalogPhase === "empty") return route.fulfill({ status: 200, json: [] });
      if (photoCatalogPhase === "multiple" && index === "upc") {
        return route.fulfill({ status: 200, json: [{ ...motoProduct, upc: "012345678905", catalog_brands: moto }] });
      }
      if (photoCatalogPhase === "mismatched" && index === "upc") {
        return route.fulfill({ status: 200, json: [{ ...canonical, catalog_brands: moto }] });
      }
      if (photoCatalogPhase === "hold") { indexEntered(); await indexHeld; }
      return route.fulfill({ status: 200, json: [canonical] }).catch(() => {});
    }
    if (discovery && !id) {
      const catalogItem = codeDiscovery ? codeProduct : audioProduct;
      if (browseTaggedPhotos && savedPost) {
        const queryIds = query.get("id") ?? "";
        assert.match(queryIds, /^in\.\(/);
        assert.ok(queryIds.includes(codeProduct.id));
        assert.ok(queryIds.includes(motoProduct.id));
        return route.fulfill({ status: 200, json: [
          { id: codeProduct.id, name: codeProduct.name, model_number: null },
          { id: motoProduct.id, name: motoProduct.name, model_number: null },
        ] });
      }
      assert.equal(query.get("id"), "in.(" + catalogItem.id + ")");
      if (searchCatalogPartial && ["missing", "aliases"].includes(viewerCatalogPhase)) {
        return route.fulfill({ status: 503, json: { message: "Synthetic product names unavailable" } });
      }
      return route.fulfill({ status: 200, json: [{ id: catalogItem.id, name: catalogItem.name, model_number: null }] });
    }
    assert.ok(!fallback || (starterReview && id === "eq." + nike.id), "a custom brand cannot search unrelated products");
    productReads.push(id);
    const slugQuery = query.get("slug") ?? "";
    if (accentBrand) {
      assert.equal(id, "eq." + accented.id);
      if (accentProduct && slugQuery.startsWith("like.")) {
        productSlugReads.push(slugQuery);
        assert.equal(query.get("limit"), "8");
        return route.fulfill({ status: 200, json: [
          { ...accentedProduct, slug: "fixture-elan-speakers" },
          { ...motoProduct, slug: "fixture-elan-cross-brand" },
          { ...accentedProduct, id: makeId("8232"), name: "Unrelated fixture model", slug: "fixture-unrelated-model" },
        ] });
      }
      if (accentProduct && (query.has("name") || query.has("model_number"))) return route.fulfill({ status: 200, json: [] });
      return route.fulfill({ status: 200, json: [accentedProduct, motoProduct] });
    }
    if (slugQuery.startsWith("like.")) return route.fulfill({ status: 200, json: [] });
    if (starterReview && id === "eq." + nike.id) {
      if (starterIndex === "partial" && query.has("model_number")) {
        return route.fulfill({ status: 503, json: { message: "Synthetic model index unavailable" } });
      }
      if (query.has("name")) {
        if (starterIndex === "capped") {
          assert.equal(query.get("limit"), "20");
          const nearMatches = Array.from({ length: 19 }, (_, i) => ({
            ...nikeProduct, id: makeId(String(8690 + i)), name: "Air Max 1 Edition " + (i + 2),
          }));
          return route.fulfill({ status: 200, json: [nikeProduct, ...nearMatches] });
        }
        return route.fulfill({ status: 200, json: starterIndex === "multiple"
          ? [nikeProduct, { ...nikeProduct, id: makeId("8240"), model_number: "Another edition" }, motoProduct]
          : [nikeProduct, motoProduct] });
      }
      return route.fulfill({ status: 200, json: [] });
    }
    if (slowCatalog && id === "eq." + nike.id) {
      nikeRequested();
      await nikeHeld;
      return route.fulfill({ status: 200, json: [nikeProduct] }).catch(() => {});
    }
    if (id === "eq." + moto.id) {
      motoRequested();
      await motoHeld;
      return route.fulfill({ status: 200, json: [motoProduct] }).catch(() => {});
    }
    assert.equal(id, "eq." + audio.id);
    if (partialEditWithMatches && query.has("model_number")) {
      return route.fulfill({ status: 503, json: { message: "Synthetic brand-scoped model index unavailable" } });
    }
    if (photoBarcode && barcodeCatalog !== "matches" &&
        [query.get("name"), query.get("model_number")].some((value) => value?.includes("012345678905"))) {
      assert.fail("photo-derived barcode should never be sent as a fuzzy name/model query");
    }
    if (photoBarcode && [query.get("name"), query.get("model_number")].some((value) =>
        value?.includes("Deferred typing"))) {
      await rescanHeld;
      return route.fulfill({ status: 200, json: [] }).catch(() => {});
    }
    if (barcodeLookup && (query.has("gtin") || query.has("upc"))) {
      if (barcodeCatalog === "held") await rescanHeld;
      assert.match(query.get("gtin") ?? query.get("upc") ?? "", /00012345678905/);
      barcodeReads.push("product");
      if (barcodeCatalog !== "matches" && barcodeCatalog !== "matches-partial") return route.fulfill({ status: 200, json: [] });
      return route.fulfill({ status: 200, json: [codeProduct, motoProduct] });
    }
    if (barcodeLookup && query.get("id")?.includes(variantCodeProduct.id)) {
      assert.equal(query.get("id"), "in.(" + variantCodeProduct.id + ")");
      barcodeReads.push("brand-scoped resolution");
      return route.fulfill({ status: 200, json: [variantCodeProduct, motoProduct] });
    }
    if (lookup) {
      if (query.has("name")) {
        if (progressive && query.get("name").includes("DX-42")) {
          productSeen();
          await heldProduct;
          return route.fulfill({ status: 200, json: progressiveKeyboard ? [laterProduct] : [] }).catch(() => {});
        }
        if (partialWithMatches && !partialProductWithMatches) {
          return route.fulfill({ status: 200, json: query.get("name").includes(lookupProduct.name)
            ? [lookupProduct, motoProduct] : [] });
        }
        return route.fulfill({ status: 503, json: { message: "Fixture name lookup unavailable" } });
      }
      if (query.has("model_number")) {
        assert.match(query.get("model_number") ?? "", /^ilike\./);
        return route.fulfill({ status: 200, json: query.get("model_number").includes("DX-42")
          ? [lookupProduct, motoProduct] : [] });
      }
      if (query.has("id")) {
        assert.match(query.get("id") ?? "", new RegExp(audioProduct.id));
      }
      return route.fulfill({ status: 200, json: [lookupProduct, motoProduct] });
    }
    // The extra response row cannot override the selected brand.
    return route.fulfill({ status: 200, json: manualCategory
      ? [manualNameMatch, unclassifiedProduct, motoProduct] : [audioProduct, motoProduct] });
  });
  await page.route((url) => url.origin === origin && url.pathname.startsWith("/storage/v1/object/product-images/"), (route) => {
    uploads++;
    assert.equal(route.request().method(), "POST");
    if (photoLabel || storageRejectsFirst || sourceRecovery) {
      const replaced = labelRetry && uploads === 2;
      assert.equal(route.request().headers()["content-type"], replaced || makeWebJpegCopy ? "image/jpeg" : "image/png");
      assert.deepEqual(route.request().postDataBuffer(),
        makeWebJpegCopy ? (replaced ? preparedJpegBytes : originalSizeFixture) : (replaced ? replacementHero : fixtureAvatarPng),
        "upload bytes are from the selected post photo, never the barcode reference");
    }
    if (storageRejectsFirst) {
      photoPaths.push(new URL(route.request().url()).pathname);
      if (uploads === 1) return route.fulfill({ status: sizeRecovery ? 413 : 400,
        json: { error: sizeRecovery ? "FixturePayloadTooLarge" : "FixtureBadRequest", message: "Synthetic unavailable upload" } });
      if (recoveredViewer) uploadedReplacement = route.request().postDataBuffer();
    }
    return route.fulfill({ status: 200, json: { Key: "product-images/fixture-upload.png" } });
  });
  if (discovery && !recoveredViewer) await page.route(at("/fixture-tagged-catalog-photo.png"), (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng }));
  if (recoveredViewer) await page.route((url) => url.origin === origin &&
    url.pathname.startsWith("/storage/v1/object/public/product-images/"), (route) => {
      if (route.request().url() !== savedPost?.image_url || !uploadedReplacement) return route.fallback();
      publishedPhotoReads++;
      assert.deepEqual(uploadedReplacement, makeWebJpegCopy ? preparedJpegBytes : replacementHero);
      return route.fulfill({ status: 200, contentType: "image/jpeg", body: uploadedReplacement });
    });
  await page.route(at("/rest/v1/products"), async (route) => {
    const request = route.request();
    if (withdrawCappedSource && request.method() === "PATCH") {
      assert.ok(savedPost);
      assert.equal(sourceWithdrawals, 0);
      const filters = new URL(request.url()).searchParams;
      assert.equal(filters.get("user_id"), "eq." + commerceCreatorId);
      assert.equal(filters.get("id"), "eq." + taggedPostId);
      assert.equal(filters.get("url"), "eq." + intendedSource);
      const patch = request.postDataJSON();
      assert.deepEqual(patch, { url: null });
      sourceWithdrawals++;
      savedPost = { ...savedPost, ...patch };
      return route.fulfill({ status: 200, json: savedPost });
    }
    if (attachLater && request.method() === "PATCH") {
      assert.ok(savedPost);
      assert.equal(attachedTags, 0, "only one deliberate tag write");
      const filters = new URL(request.url()).searchParams;
      assert.equal(filters.get("user_id"), "eq." + commerceCreatorId);
      assert.equal(filters.get("id"), "eq." + taggedPostId);
      const patch = request.postDataJSON();
      if (attachLater === "retired" && retiredTagRejected) {
        assert.equal(filters.get("title"), "eq." + postText);
        assert.deepEqual(patch, { title: captionAfterTagRetires });
        savedPost = { ...savedPost, ...patch };
        captionEdits++;
        return route.fulfill({ status: 200, json: savedPost });
      }
      assert.equal(filters.get("catalog_product_id"), "is.null");
      assert.equal(filters.get("catalog_variant_id"), "is.null");
      assert.equal(filters.get("brand"), "eq.");
      assert.equal(filters.get("category"), "eq.uncategorized");
      assert.deepEqual(patch, { brand: audio.name, category: "electronics",
        catalog_product_id: audioProduct.id, catalog_variant_id: null,
        ...(attachLater === "retired" ? { title: captionAfterTagRetires } : {}) });
      if (attachLater === "retired") {
        assert.equal(filters.get("title"), "eq." + postText);
        retiredTagRejected = true;
        return route.fulfill({ status: 409, json: { code: "23503", constraint: "products_catalog_product_id_fkey" } });
      }
      savedPost = { ...savedPost, ...patch };
      attachedTags++;
      return attachLater === "lost-ack"
        ? route.fulfill({ status: 503, json: { message: "Synthetic acknowledgement unavailable" } })
        : route.fulfill({ status: 200, json: savedPost });
    }
    if (unlistedCategoryEdits && request.method() === "PATCH") {
      assert.ok(savedPost);
      assert.ok(categoryEdits < 2, "only two deliberate category edits");
      const filters = new URL(request.url()).searchParams;
      assert.equal(filters.get("user_id"), "eq." + commerceCreatorId);
      assert.equal(filters.get("id"), "eq." + taggedPostId);
      assert.equal(filters.get("category"), "eq." + (categoryEdits === 0 ? "uncategorized" : "home"));
      const patch = request.postDataJSON();
      assert.deepEqual(patch, { category: categoryEdits === 0 ? "home" : "uncategorized" });
      categoryEdits++;
      savedPost = { ...savedPost, ...patch };
      return route.fulfill({ status: 200, json: savedPost });
    }
    if (linkedRecovery && request.method() === "PATCH") {
      assert.ok(savedPost);
      const filters = new URL(request.url()).searchParams;
      assert.equal(filters.get("user_id"), "eq." + commerceCreatorId);
      assert.equal(filters.get("id"), "eq." + taggedPostId);
      assert.equal(filters.get("url"), touchSource ? "is.null" : removePublishedSource ? "eq." + intendedSource : null);
      assert.equal(filters.get("price"), null);
      assert.equal(filters.get("brand"), detachTag && !tagOnlyReceipt ? "eq." + audio.name : null);
      assert.equal(filters.get("catalog_product_id"), detachTag ? "eq." + codeProduct.id : null);
      assert.equal(filters.get("catalog_variant_id"), detachTag
        ? staleTagWrites ? "eq." + nextVariantId : "is.null" : null);
      const patch = request.postDataJSON();
      assert.deepEqual(patch, {
        ...(!tagOnlyReceipt ? { title: revisedCaption } : {}),
        ...(touchSource ? { url: intendedSource } : removePublishedSource ? { url: null } : {}),
        ...(detachTag && !tagOnlyReceipt ? { brand: correctedBrand } : {}),
        ...(detachTag ? { catalog_product_id: null, catalog_variant_id: null } : {}),
      });
      if (tagOnlyReceipt && !lostTagReceipts) {
        if (tagOnlyReceipt === "after") {
          savedPost = { ...savedPost, ...patch };
          captionEdits++;
        }
        lostTagReceipts++;
        return route.fulfill({ status: 503, json: { message: "Synthetic save acknowledgement unavailable" } });
      }
      if (tagChangesDuringSave && !staleTagWrites) {
        // Same author's post was refreshed by an independent catalog edit.
        // A conditional update with the old variant receipt matches no row.
        savedPost = { ...savedPost, catalog_variant_id: nextVariantId };
        staleTagWrites++;
        return route.fulfill({ status: 200, json: null });
      }
      captionEdits++;
      savedPost = { ...savedPost, ...patch };
      return route.fulfill({ status: 200, json: savedPost });
    }
    if (request.method() !== "POST") {
      if (!savedPost) return route.fallback();
      const original = await route.fetch();
      const rows = await original.json();
      const stillTagged = joinedDiscovery && viewerCatalogPhase !== "creator"
        ? [{ ...savedPost, id: makeId("8353"), title: stillTaggedCaption, brand: audio.name,
          catalog_product_id: codeProduct.id, catalog_variant_id: null, url: null }] : [];
      const browsingPhotos = browseTaggedPhotos ? [
        ...(!sparseTagGallery ? [{ ...savedPost, id: taggedBrowseSiblingFixtureId, title: siblingName, url: null,
          ...(tagCreatorBoundary ? { user_id: secondTagCreator } : {}) }] : []),
        ...(tagCreatorBoundary ? [{ ...savedPost, id: makeId("8364"), title: blockedName, url: null,
          user_id: blockedTagCreator, image_url: blockedImage }] : []),
        ...(adjacentTagPhotos ? [{ ...savedPost, id: anotherTagPhotoId, title: anotherTagPhotoName, url: gallerySource,
          created_at: "2026-12-19T14:00:00.000Z",
          ...(blockedTagReturn ? { user_id: blockedTagCreator, image_url: blockedImage } : {}) }] : []),
        { ...savedPost, id: makeId("8359"), title: differentName, catalog_product_id: motoProduct.id, url: null },
        { ...savedPost, id: makeId("8360"), title: coveredName, url: null,
          product_moderation: [{ status: "approved", is_hidden: false, is_blurred: true }] },
        { ...savedPost, id: makeId("8361"), title: pendingName, url: null,
          product_moderation: [{ status: "pending", is_hidden: false, is_blurred: false }] },
        { ...savedPost, id: makeId("8362"), title: protectedName, url: null,
          image_url: "https://vmyxehlsuxkgfebbbzmv.supabase.co/storage/v1/object/public/product-images/synthetic/synthetic.png" },
      ] : [];
      return route.fulfill({ response: original, json: [...rows, savedPost, ...stillTagged, ...browsingPhotos] });
    }
    const body = route.request().postDataJSON();
    postBodies.push(body);
    if (rejectedTag && postBodies.length === 1) {
      if (verifyDefinitiveMarker) {
        assert.match(await page.evaluate((key) => sessionStorage.getItem(key) ?? "", publishMarker), /^\d+:\d+$/);
      }
      assert.equal(body.catalog_product_id, starterRetirement ? nikeProduct.id : audioProduct.id);
      const constraint = rejectedTag === "retired" ? "products_catalog_product_id_fkey" : "products_user_id_fkey";
      return route.fulfill({ status: 409, json: { code: "23503",
        message: 'insert or update on table "products" violates foreign key constraint "' + constraint + '"',
        details: "Synthetic internal diagnostic that must not appear in the UI" } });
    }
    if (discovery) savedPost = { ...body, id: taggedPostId, image_url: recoveredViewer ? body.image_url : approvedPhoto,
      created_at: "2026-12-20T16:00:00.000Z",
      product_moderation: [{ status: "approved", is_hidden: false, is_blurred: false }] };
    return route.fulfill({ status: 201, json: {
      id: taggedPostId, catalog_product_id: body.catalog_product_id, catalog_variant_id: null,
    } });
  });
  await page.route(at("/rest/v1/product_moderation"), (route) => route.fulfill({ status: 201, json: [] }));
  await page.route(at("/functions/v1/moderate-product-image"), (route) =>
    route.fulfill({ status: 200, json: { status: "approved" } }));
  await page.goto(origin + "/upload");
  if (useTouch) await page.evaluate(() => {
    window.fixtureStudioTouches = 0;
    document.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch") window.fixtureStudioTouches++;
    });
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const caption = page.getByRole("textbox", { name: "Caption", exact: true });
  const brand = page.getByRole("textbox", { name: "Brand", exact: true });
  const rehearsePreview = async (expectedBytes, expectedCaption, closeViaEscape) => {
    const preview = button("Preview post");
    const heading = page.getByRole("heading", { name: "Preview your post", exact: true });
    const dialog = page.getByRole("dialog").filter({ has: heading });
    const before = [uploads, postBodies.length];
    await preview.press("Enter");
    await heading.waitFor();
    await dialog.getByText(expectedCaption || "You haven’t added a caption yet.", { exact: true }).waitFor();
    await dialog.getByText("Nothing has been published from this preview.", { exact: true }).waitFor();
    assert.equal(await dialog.getByText(codeProduct.name, { exact: false }).count(), 0);
    assert.equal(await dialog.getByText(intendedSource, { exact: false }).count(), 0);
    assert.equal(await dialog.getByRole("button", { name: "Publish to Feed", exact: true }).count(), 0);
    await dialog.getByRole("button", { name: "Back to draft", exact: true }).and(page.locator(":focus")).waitFor();
    const bytes = await dialog.locator("img").first().evaluate(async (img) => {
      const local = img.currentSrc || img.src;
      if (!local.startsWith("blob:") && !local.startsWith("data:")) throw new Error("Preview image was not browser-local");
      return Array.from(new Uint8Array(await (await fetch(local)).arrayBuffer()));
    });
    assert.deepEqual(bytes, Array.from(expectedBytes), "only the selected post photo is previewed");
    if (closeViaEscape) await page.keyboard.press("Escape");
    else await dialog.getByRole("button", { name: "Back to draft", exact: true }).press("Enter");
    await dialog.waitFor({ state: "hidden" });
    await preview.and(page.locator(":focus")).waitFor();
    assert.equal(await caption.inputValue(), expectedCaption);
    assert.deepEqual([uploads, postBodies.length], before, "preview never initiates a storage upload or a post");
  };

  const postedPhotoNotice = page.getByText("This is the photo people can see when you publish. Check it for personal details.", { exact: true });
  const referenceNotice = page.getByText("Use the suggestion control below to check the barcode. This separate photo won’t be shared.", { exact: true });
  const postText = captionTag ? "My Nike Air Max 1 by the door." : attachLater ? "The new finish looks great on my workbench." : photoOnly ? ambiguousCaption ? "Nike Air Max 1 and adidas Samba OG by the door." : "My handmade walnut offcut stand." : discovery ? "My favorite part of the setup." : "The speaker I keep on my workbench.";
  if (mode === "caption-backup") {
    const save = button("Save caption on this phone");
    const restore = button("Restore saved caption");
    const remove = button("Remove saved caption");
    await caption.fill(postText);
    const [firstChooser] = await Promise.all([page.waitForEvent("filechooser"), button("Photo Library").press("Enter")]);
    await firstChooser.setFiles({ name: "first-photo.png", mimeType: "image/png", buffer: fixtureAvatarPng });
    await page.getByText("Photo Ready", { exact: true }).waitFor();
    await save.press("Enter");
    await page.getByText("Caption saved on this phone.", { exact: true }).waitFor();
    assert.equal(uploads, 0);
    assert.equal(postBodies.length, 0);
    await page.reload();
    await restore.waitFor();
    assert.equal(await caption.inputValue(), "");
    assert.equal(await page.getByText("Photo Ready", { exact: true }).count(), 0, "the saved caption must not restore the photo");
    await caption.fill("Another caption already in progress");
    assert.equal(await restore.count(), 0, "restoring must not replace in-progress text");
    await caption.fill("");
    await restore.press("Enter");
    await page.waitForFunction((text) => document.querySelector('[aria-label="Caption"]')?.value === text, postText);
    assert.equal(await caption.inputValue(), postText);
    await remove.press("Enter");
    await page.getByText("Saved caption removed from this phone.", { exact: true }).waitFor();
    assert.equal(await caption.inputValue(), postText, "removing the backup must not clear live text");
    await save.press("Enter");
    await page.getByText("Caption saved on this phone.", { exact: true }).waitFor();
    const [freshChooser] = await Promise.all([page.waitForEvent("filechooser"), button("Photo Library").press("Enter")]);
    await freshChooser.setFiles({ name: "new-photo.png", mimeType: "image/png", buffer: fixtureAvatarPng });
    await page.getByText("Photo Ready", { exact: true }).waitFor();
    await button("Publish to Feed").press("Enter");
    await page.getByText("Post saved.", { exact: true }).waitFor();
    await page.waitForFunction(() => !Object.keys(sessionStorage).some((key) => key.startsWith("penchant.caption-draft.v1.")));
    await restore.waitFor({ state: "hidden" });
    await page.reload();
    await caption.waitFor();
    assert.equal(await restore.count(), 0, "confirmed publishing clears the matching backup");
    assert.equal(uploads, 1);
    assert.equal(postBodies.length, 1);
    assert.equal(postBodies[0].title, postText);
    return;
  }
  await caption.fill(postText);
  assert.equal(await page.getByRole("textbox", { name: "Post title", exact: true }).count(), 0);
  assert.equal(await page.getByRole("textbox", { name: "Price (USD)", exact: true }).count(), 0);
  await page.getByText("Your post is the photo and caption above.", { exact: true }).waitFor();
  const sameOrder = await page.evaluate(() => {
    const first = document.querySelector('[aria-label="Caption"]');
    const next = document.querySelector('[aria-label="Brand"]');
    return Boolean(first && next && (first.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  assert.equal(sameOrder, true);
  if (retiredTagViewerFlow) {
    const retry = button("Retry brand suggestions");
    await brand.fill(audio.name);
    await retry.waitFor();
    assert.equal(await brand.inputValue(), audio.name);
    assert.equal(await caption.inputValue(), postText);
    assert.equal(uploads + postBodies.length, 0);
    brandGapUnavailable = false;
    await retry.press("Enter");
    await button("Brand suggestion: " + audio.name).waitFor();
  }
  const expectedBrand = photoOnly ? "" : accentBrand ? accented.name
    : starter || slowCatalog ? starterBrand : fallback || changeBrand ? "An Unlisted Fixture Brand" : audio.name;
  if (photoOnly) {
    await caption.fill(postText);
    assert.equal(await brand.inputValue(), "");
    assert.equal(await postedPhotoNotice.count(), 0, "do not describe an unselected post photo");
    assert.equal(optionalCatalogReads, 0);
    if (ambiguousCaption) {
      const anyCaptionSuggestion = page.getByRole("button", { name: /^Use caption suggestion:/ });
      assert.equal(await anyCaptionSuggestion.count(), 0);
      await caption.fill("Nike Air Max 1.5 by the door");
      assert.equal(await anyCaptionSuggestion.count(), 0);
      await caption.fill("See https://fixture.example/Nike-Air-Max-1");
      assert.equal(await anyCaptionSuggestion.count(), 0);
      await caption.fill(postText);
      assert.equal(await anyCaptionSuggestion.count(), 0);
      assert.deepEqual(postBodies, []);
    }
  } else if (mode === "keyboard") {
    const product = page.getByRole("textbox", { name: "Search products for selected brand", exact: true });
    const brandChoice = button("Brand suggestion: " + audio.name);
    await brand.fill(audio.name);
    await brandChoice.waitFor();
    await brand.press("Enter");
    assert.equal(await product.count(), 0, "Enter with no highlighted choice never tags a brand");
    await brand.press("ArrowDown");
    await page.getByText(`Brand suggestion 1 of 1: ${audio.name}`, { exact: true }).waitFor();
    await brand.press("Escape");
    await brandChoice.waitFor({ state: "hidden" });
    assert.equal(await brand.inputValue(), audio.name);
    await brand.press("ArrowDown");
    await brandChoice.waitFor();
    await brand.press("Enter");
    await product.and(page.locator(":focus")).waitFor();
    const selectWithKeyboard = async () => {
      await product.fill(audioProduct.name);
      await button("Product suggestion: " + audioProduct.name).waitFor();
      await product.press("ArrowDown");
      await page.getByText(`Product suggestion 1 of 1: ${audioProduct.name}`, { exact: true }).waitFor();
      await product.press("Enter");
      await button("Change selected product").and(page.locator(":focus")).waitFor();
    };
    await selectWithKeyboard();
    await page.getByText("Electronics · Filled from the product", { exact: true }).waitFor();
    await button("Change selected product").press("Enter");
    await product.and(page.locator(":focus")).waitFor();
    await selectWithKeyboard();
    assert.equal(await caption.inputValue(), postText);
    assert.equal(uploads, 0);
    assert.deepEqual(postBodies, []);
  } else if (accentBrand) {
    await brand.fill("cafe el");
    await button("Brand suggestion: " + accented.name).press("Enter");
    assert.ok(slugReads.includes("like.cafe-el%"));
    assert.equal(await button("Brand suggestion: " + moto.name).count(), 0);
    const knownProduct = button("Product suggestion: " + accentedProduct.name);
    if (accentProduct) {
      const typedProduct = page.getByRole("textbox", { name: "Search products for selected brand", exact: true });
      await typedProduct.fill("fixture elan sp");
      await page.waitForFunction(() => [...document.querySelectorAll('[role="button"]')].some((node) =>
        node.getAttribute("aria-label") === "Product suggestion: Fixture Élan Speakers"));
      assert.ok(productSlugReads.includes("like.fixture-elan-sp%"));
      assert.equal(await button("Product suggestion: Unrelated fixture model").count(), 0);
    }
    await knownProduct.waitFor();
    assert.equal(await button("Product suggestion: " + motoProduct.name).count(), 0);
    await knownProduct.press("Enter");
    await page.getByText("Electronics · Filled from the product", { exact: true }).waitFor();
  } else if (manualCategory) {
    const home = button("Category: Home");
    await home.press("Enter");
    await brand.fill(audio.name);
    await button("Brand suggestion: " + audio.name).press("Enter");
    await button("Product suggestion: " + audioProduct.name).press("Enter");
    const automatic = page.getByText("Electronics · Filled from the product", { exact: true });
    await automatic.waitFor();
    await brand.fill("An Unlisted Fixture Brand");
    await automatic.waitFor({ state: "hidden" });
    assert.equal(await home.getAttribute("aria-pressed"), "true");
    await brand.fill(audio.name);
    await button("Brand suggestion: " + audio.name).press("Enter");
    await button("Product suggestion: " + unclassifiedProduct.name).press("Enter");
    assert.equal(await automatic.count(), 0, "conflicting catalog metadata must not use the family override");
    assert.equal(await home.getAttribute("aria-pressed"), "true", "a conflicting department must not erase a manual category");
  } else if (slowCatalog) {
    try {
      await brand.fill(audio.name);
      await aliasEntered;
      await button("Brand suggestion: " + audio.name).waitFor();
      releaseAlias();
      await brand.fill(nike.name);
      await button("Brand suggestion: " + nike.name).press("Enter");
      await nikeEntered;
      await page.getByText("Showing starter products while checking the catalog…", { exact: true }).waitFor();
      await button("Product suggestion: Air Max 1").press("Enter");
      releaseNike();
      await page.getByText("Shoes · Filled from the product", { exact: true }).waitFor();
      await page.getByText("This starter suggestion fills the category but doesn’t link a catalog product.", { exact: true }).waitFor();
    } finally {
      releaseAlias();
      releaseNike();
    }
  } else if (photoLabel) {
    const scan = button("Suggest brand and product from photo");
    const reference = button("Choose a separate barcode photo");
    await caption.fill(postText);
    assert.equal(await reference.count(), 0, "a label photo is optional and belongs to a selected post photo");
    const [hero] = await Promise.all([page.waitForEvent("filechooser"), activate(button("Photo Library"))]);
    if (makeWebJpegCopy) {
      originalSizeFixture = Buffer.from(await page.evaluate(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 1830;
        canvas.height = 160;
        const context = canvas.getContext("2d");
        context.fillStyle = "#414c65";
        context.fillRect(0, 0, 1830, 160);
        context.fillStyle = "#ba8650";
        context.fillRect(100, 35, 1200, 70);
        return [...new Uint8Array(await (await fetch(canvas.toDataURL("image/jpeg", 0.95))).arrayBuffer())];
      }));
      await hero.setFiles({ name: "fixture-original-post.jpg", mimeType: "image/jpeg", buffer: originalSizeFixture });
    } else await hero.setFiles({ name: "fixture-no-code.png", mimeType: "image/png", buffer: fixtureAvatarPng });
    await page.getByText("Photo Ready", { exact: true }).waitFor();
    if (!labelRetry || recoveredViewer) {
      const [large] = await Promise.all([page.waitForEvent("filechooser"), activate(reference)]);
      await large.setFiles({ name: "fixture-large-label.jpg", mimeType: "image/jpeg", buffer: replacementJpeg });
      await button("Use post photo for barcode").waitFor();
      await activate(scan);
      await page.getByText("This photo is too large to check for a barcode. Choose a smaller close-up or enter the details yourself.", { exact: true }).waitFor();
      assert.deepEqual([uploads, postBodies.length, unscopedReads.length], [0, 0, 0],
        "a label outside the local size limit never reaches the catalog");
      assert.equal(await caption.inputValue(), postText);
    }
    const labelControl = labelRetry && !recoveredViewer ? reference : button("Change barcode photo");
    const [label] = await Promise.all([page.waitForEvent("filechooser"), activate(labelControl)]);
    await label.setFiles({ name: "package-label.jpg", mimeType: "image/jpeg", buffer: replacementJpeg });
    await button("Use post photo for barcode").waitFor();
    await referenceNotice.waitFor();
    await postedPhotoNotice.waitFor();
    assert.equal(await caption.inputValue(), postText);
    assert.deepEqual([uploads, postBodies.length, unscopedReads.length], [0, 0, 0],
      "choosing a reference photo never uploads, publishes or looks up a code");
    await activate(scan);
    const use = button("Use suggested product: Fixture Audio, Fixture Barcode Speakers");
    await use.waitFor();
    assert.equal(await brand.inputValue(), "", "matching is advisory until the creator chooses");
    await activate(use);
    await page.getByText("Electronics · Filled from the product", { exact: true }).waitFor();
    assert.equal(await brand.inputValue(), audio.name);
    assert.equal(await caption.inputValue(), postText);
    assert.equal(uploads, 0);
  } else if (photoBrand) {
    const scan = button("Suggest brand and product from photo");
    const use = button(`Use suggested product: ${audio.name}, ${codeProduct.name}`);
    assert.equal(await scan.count(), 0);
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), button("Photo Library").press("Enter")]);
    await picker.setFiles({ name: separateLabelBoundary ? "fixture-no-code.png" : "fixture-picked.png",
      mimeType: "image/png", buffer: fixtureAvatarPng });
    await scan.waitFor();
    if (separateLabelBoundary) {
      const [reference] = await Promise.all([page.waitForEvent("filechooser"), button("Choose a separate barcode photo").press("Enter")]);
      await reference.setFiles({ name: "private-reference.jpg", mimeType: "image/jpeg", buffer: replacementJpeg });
      await referenceNotice.waitFor();
      assert.equal(uploads, 0);
    }
    await page.clock.install();
    if (photoScanBoundary) {
      const chosen = button(`Use suggested product: ${audio.name}, ${codeProduct.name}`);
      const photoReady = page.getByText("Photo Ready", { exact: true });
      const scanStatus = page.getByText("Checking barcode…", { exact: true });
      await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
      await scan.press("Enter");
      await scanStatus.waitFor();
      await page.getByRole("tab", { name: /Feed$/ }).press("Enter");
      await page.waitForURL(origin + "/");
      await page.clock.runFor(900);
      assert.deepEqual(unscopedReads, [], "leaving Upload cancels recognition before any index query");
      await page.getByRole("tab", { name: /Upload$/ }).press("Enter");
      await page.waitForURL(origin + "/upload");
      await scan.waitFor();
      assert.equal(await chosen.count(), 0);
      assert.equal(await scan.isEnabled(), true);
      await photoReady.waitFor();
      if (separateLabelBoundary) await referenceNotice.waitFor();
      assert.equal(await caption.inputValue(), postText);

      try {
        // Hold the index responses after the image is recognized, then sign
        // out and return as a different fixture user. The results are still
        // private to the old compose session and cannot reopen.
        const signOut = button("Sign Out");
        photoCatalogPhase = "hold";
        const starts = page.waitForRequest((request) => {
          const url = new URL(request.url());
          return url.pathname === "/rest/v1/catalog_products" && url.searchParams.has("gtin");
        }, { timeout: 8_000 });
        await scan.press("Enter");
        await page.clock.runFor(800);
        await starts;
        await page.getByRole("tab", { name: /Profile$/ }).press("Enter");
        await page.waitForURL(origin + "/profile");
        await page.clock.resume();
        await signOut.press("Enter");
        await page.getByText("You’re not signed in.", { exact: true }).locator("..")
          .getByRole("button", { name: "Sign In", exact: true }).press("Enter");
        await page.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await button("Sign in").press("Enter");
        await page.waitForURL(origin + "/profile");
        await page.getByRole("tab", { name: /Upload$/ }).press("Enter");
        await page.waitForURL(origin + "/upload");
        await caption.waitFor();
        assert.equal(await caption.inputValue(), "");
        await caption.fill("Second fixture creator keeps this caption");
        releaseIndex();
        await page.clock.runFor(900);
        assert.equal(await chosen.count(), 0);
        assert.equal(await photoReady.count(), 0);
        assert.equal(await scan.count(), 0);
        assert.equal(await brand.inputValue(), "");
        assert.equal(await caption.inputValue(), "Second fixture creator keeps this caption");
        if (separateLabelBoundary) {
          assert.equal(await referenceNotice.count(), 0);
          assert.equal(await button("Change barcode photo").count(), 0);
          const oldRequests = unscopedReads.length;
          const [nextPhoto] = await Promise.all([page.waitForEvent("filechooser"), button("Photo Library").press("Enter")]);
          await nextPhoto.setFiles({ name: "fixture-no-code.png", mimeType: "image/png", buffer: fixtureAvatarPng });
          await button("Choose a separate barcode photo").waitFor();
          assert.equal(await referenceNotice.count(), 0);
          await scan.press("Enter");
          await page.getByText("No readable product barcode found. You can enter the brand yourself or skip product details.", { exact: true }).waitFor();
          assert.equal(await chosen.count(), 0);
          assert.equal(unscopedReads.length, oldRequests, "the second owner must never look up the previous private label");
          assert.equal(await caption.inputValue(), "Second fixture creator keeps this caption");
        }
        assert.equal(uploads, 0);
        assert.deepEqual(postBodies, []);
      } finally {
        releaseIndex();
      }
      return;
    }
    const tryScan = async () => {
      await scan.press("Enter");
      await page.clock.runFor(850);
    };
    const unavailable = "The product catalog couldn’t be checked. Retry or enter the brand yourself.";
    await tryScan();
    await page.getByText(unavailable, { exact: true }).waitFor();
    assert.equal(await use.count(), 0, "one working index is insufficient to suggest a unique tag");
    photoCatalogPhase = "empty";
    await tryScan();
    await page.getByText("No exact product match came back. Choose a brand to check more product codes, or skip product details.", { exact: true }).waitFor();
    photoCatalogPhase = "multiple";
    await tryScan();
    await page.getByText("More than one product matches. Choose a brand to narrow the search.", { exact: true }).waitFor();
    photoCatalogPhase = "mismatched";
    await tryScan();
    await page.getByText(unavailable, { exact: true }).waitFor();
    photoCatalogPhase = "hold";
    try {
      await tryScan();
      await indexStarted;
      await brand.fill("Brand I typed myself");
      await scan.waitFor({ state: "hidden" });
      releaseIndex();
      await page.clock.runFor(850);
      assert.equal(await brand.inputValue(), "Brand I typed myself");
      assert.equal(await use.count(), 0, "a completed index request must not replace manual input");
    } finally {
      releaseIndex();
    }
    photoCatalogPhase = "matches";
    await brand.fill("");
    await tryScan();
    await use.waitFor();
    assert.equal(await brand.inputValue(), "");
    assert.equal(await caption.inputValue(), postText);
    assert.equal(await button("Change selected product").count(), 0);
    assert.equal(uploads, 0);
    assert.deepEqual(postBodies, []);
    await use.press("Enter");
    await page.getByText("Electronics · Filled from the product", { exact: true }).waitFor();
    assert.equal(await brand.inputValue(), audio.name);
    const draftCaption = button("Use matched product as caption");
    const undoCaption = button("Undo suggested caption");
    assert.equal(await caption.inputValue(), postText);
    assert.equal(await draftCaption.count(), 0, "caption drafting never competes with text already entered");
    await caption.fill("");
    await draftCaption.press("Enter");
    assert.equal(await caption.inputValue(), `${audio.name} ${codeProduct.name}`);
    assert.equal(uploads, 0);
    assert.deepEqual(postBodies, []);
    await undoCaption.press("Enter");
    assert.equal(await caption.inputValue(), "");
    await draftCaption.press("Enter");
    await caption.fill(postText);
    assert.equal(await undoCaption.count(), 0, "undo may not delete new writing");
    const [replacement] = await Promise.all([page.waitForEvent("filechooser"), button("Change photo").press("Enter")]);
    await replacement.setFiles({ name: "fixture-replacement.png", mimeType: "image/png", buffer: fixtureAvatarPng });
    await page.getByText("Photo Ready", { exact: true }).waitFor();
    await caption.fill("");
    assert.equal(await draftCaption.count(), 0, "a caption offer cannot be reused on a different photo");
    await caption.fill(postText);
    assert.ok(unscopedReads.includes("gtin") && unscopedReads.includes("upc"));
  } else if (barcodeLookup) {
    await brand.fill(audio.name);
    await button("Brand suggestion: " + audio.name).press("Enter");
    const filter = page.getByRole("textbox", { name: "Search products for selected brand", exact: true });
    if (photoBarcode) {
      const scan = button("Read product barcode from photo");
      assert.equal(await scan.count(), 0, "selecting a brand without a photo does not offer a scan");
      const [picked] = await Promise.all([page.waitForEvent("filechooser"), button("Photo Library").press("Enter")]);
      await picked.setFiles({ name: "fixture-no-code.png", mimeType: "image/png", buffer: fixtureAvatarPng });
      await page.getByText("Photo Ready", { exact: true }).waitFor();
      await scan.waitFor();
      await page.clock.install();
      await filter.fill("Earlier manual model");
      await scan.press("Enter");
      await page.clock.runFor(800);
      await page.getByText("No readable product barcode found. Type it in or leave the product blank.", { exact: true }).waitFor();
      assert.equal(await filter.inputValue(), "Earlier manual model", "no result keeps existing search text");
      assert.equal(await caption.inputValue(), postText);
      assert.deepEqual(barcodeReads, []);
      assert.equal(uploads, 0);
      const [multipleCodes] = await Promise.all([page.waitForEvent("filechooser"), button("Change photo").press("Enter")]);
      await multipleCodes.setFiles({ name: "fixture-multiple-codes.png", mimeType: "image/png", buffer: fixtureAvatarPng });
      await page.getByText("Photo Ready", { exact: true }).waitFor();
      await scan.press("Enter");
      await page.clock.runFor(850);
      await page.getByText("More than one product barcode was found. Try a photo with one barcode or search by name.", { exact: true }).waitFor();
      assert.equal(await filter.inputValue(), "Earlier manual model");
      assert.equal(await caption.inputValue(), postText);
      assert.equal(await button("Change selected product").count(), 0);
      assert.deepEqual(barcodeReads, [], "ambiguous photos do not query any barcode");
      assert.deepEqual(postBodies, []);
      const [replacement] = await Promise.all([page.waitForEvent("filechooser"), button("Change photo").press("Enter")]);
      await replacement.setFiles({ name: "fixture-picked.png", mimeType: "image/png", buffer: fixtureAvatarPng });
      await page.getByText("Photo Ready", { exact: true }).waitFor();
      await scan.press("Enter");
      await page.getByText("Checking barcode…", { exact: true }).waitFor();
      await filter.fill("My manually entered model");
      await page.clock.runFor(800);
      assert.equal(await filter.inputValue(), "My manually entered model", "a late code must not overwrite what the creator typed");
      assert.deepEqual(barcodeReads, []);
      barcodeCatalog = "partial";
      await scan.press("Enter");
      await page.clock.runFor(850);
      await page.getByText("Barcode read, but the catalog couldn’t be checked. You can retry or search by name.", { exact: true }).waitFor();
      assert.equal(await filter.inputValue(), "012345678905");
      assert.equal(await caption.inputValue(), postText);
      assert.equal(uploads, 0);
      barcodeCatalog = "empty";
      await button("Retry product suggestions").press("Enter");
      await page.clock.runFor(850);
      await page.getByText("Barcode read, but no match came back for Fixture Audio. Search by name or leave the product blank.", { exact: true }).waitFor();
      assert.equal(await button("Change selected product").count(), 0);
      await button("Browse products without barcode").press("Enter");
      assert.equal(await filter.inputValue(), "");
      assert.ok(await filter.evaluate((node) => document.activeElement === node), "return keyboard focus to the search field");
      await page.clock.runFor(850);
      await button("Product suggestion: " + audioProduct.name).waitFor();
      assert.equal(await brand.inputValue(), audio.name);
      assert.equal(await caption.inputValue(), postText);
      assert.equal(uploads, 0, "browse recovery must not upload a photo");
      barcodeCatalog = "matches-partial";
      await scan.press("Enter");
      await page.clock.runFor(850);
      await page.getByText("Barcode read. Some catalog matches couldn’t be checked. Review a match or retry.", { exact: true }).waitFor();
      await button("Product suggestion: " + codeProduct.name).waitFor();
      assert.equal(await button("Change selected product").count(), 0);
      assert.equal(await button("Product suggestion: " + motoProduct.name).count(), 0);
      assert.equal(await filter.inputValue(), "012345678905");
      barcodeCatalog = "matches";
      await button("Retry product suggestions").press("Enter");
      await page.clock.runFor(850);
      await page.getByText("Barcode found. Review the matching products before choosing one.", { exact: true }).waitFor();
      assert.equal(await button("Retry product suggestions").count(), 0);
      assert.equal(await filter.inputValue(), "012345678905");
      assert.equal(uploads, 0, "checking the selected photo must not upload it");
      assert.deepEqual(postBodies, []);

      // A new photo cannot bring the old photo's barcode back as a manual query.
      await button("Product suggestion: " + codeProduct.name).waitFor();
      const beforeAmbiguous = barcodeReads.length;
      const replace = async (name) => {
        const [picker] = await Promise.all([page.waitForEvent("filechooser"), button("Change photo").press("Enter")]);
        await picker.setFiles({ name, mimeType: "image/png", buffer: fixtureAvatarPng });
        await page.getByText("Photo Ready", { exact: true }).waitFor();
      };
      await replace("fixture-multiple-codes.png");
      await scan.press("Enter");
      await page.clock.runFor(850);
      await page.getByText("More than one product barcode was found. Try a photo with one barcode or search by name.", { exact: true }).waitFor();
      assert.equal(await filter.inputValue(), "", "the replaced photo’s barcode is not a manually entered value");
      assert.equal(barcodeReads.length, beforeAmbiguous);
      assert.equal(await caption.inputValue(), postText);
      assert.equal(uploads, 0);
      await replace("fixture-picked-again.png");
      await scan.press("Enter");
      await page.clock.runFor(850);

      // Leave the same search, then scan the same code while both newer
      // requests are still outstanding. A prior match must not be clickable.
      await button("Product suggestion: " + codeProduct.name).waitFor();
      barcodeCatalog = "held";
      try {
        await filter.fill("Deferred typing");
        await scan.press("Enter");
        await page.clock.runFor(850);
        assert.equal(await filter.inputValue(), "012345678905");
        assert.equal(await button("Product suggestion: " + codeProduct.name).count(), 0,
          "a revisited code must not expose the previous lookup while its new request is pending");
        await page.getByText("Barcode read. Checking this brand’s catalog…", { exact: true }).waitFor();
      } finally {
        barcodeCatalog = "matches";
        releaseRescan();
      }
    } else await filter.fill("0 12345-67890 5");
    await button("Product suggestion: " + codeProduct.name).waitFor();
    const derivative = button("Product suggestion: " + variantCodeProduct.name);
    await derivative.waitFor();
    assert.equal(await button("Change selected product").count(), 0, "a barcode search never applies a tag on its own");
    assert.equal(await button("Product suggestion: " + motoProduct.name).count(), 0);
    assert.ok(barcodeReads.includes("brand-scoped resolution"));
    await derivative.press("Enter");
    await page.getByText("Electronics · Filled from the product", { exact: true }).waitFor();
  } else if (captionTag) {
    const suggestion = button("Use caption suggestion: Nike, Air Max 1");
    const shoes = page.getByText("Shoes · Filled from the product", { exact: true });
    const home = button("Category: Home");
    await suggestion.waitFor();
    if (touchCaption) {
      await activate(home);
      assert.equal(await home.getAttribute("aria-pressed"), "true");
      await suggestion.scrollIntoViewIfNeeded();
      const initial = await suggestion.boundingBox();
      assert.ok(initial && initial.width >= 44 && initial.height >= 44);
      assert.ok(initial.x >= 0 && initial.x + initial.width <= 321, "the optional suggestion fits a 320px viewport");
    }
    assert.equal(await brand.inputValue(), "", "a caption does not auto-apply a brand");
    assert.equal(await button("Change selected product").count(), 0);
    await caption.fill("Nike Air Max 1 and adidas Samba OG both on my shelf");
    await suggestion.waitFor({ state: "hidden" });
    await caption.fill("My Nike Air Max 100 by the door");
    assert.equal(await suggestion.count(), 0, "do not match the prefix of another model");
    await caption.fill(postText);
    await suggestion.waitFor();
    await page.getByText("Uses your text, not the photo. Adds a category, not a catalog link.", { exact: true }).waitFor();
    assert.equal(await brand.inputValue(), "");
    assert.equal(productReads.length, 0);
    assert.equal(uploads, 0);
    assert.deepEqual(postBodies, []);
    await activate(suggestion);
    await shoes.waitFor();
    if (touchCaption) {
      await activate(button("Change selected product"));
      await shoes.waitFor({ state: "hidden" });
      assert.equal(await home.getAttribute("aria-pressed"), "true", "clearing an optional pick keeps the earlier manual category");
      assert.equal(await caption.inputValue(), postText);
      await brand.fill("");
      await suggestion.waitFor();
      await activate(suggestion);
      await shoes.waitFor();
      assert.ok(await page.evaluate(() => window.fixtureStudioTouches) >= 4);
    }
    await page.getByText("This starter suggestion fills the category but doesn’t link a catalog product.", { exact: true }).waitFor();
    assert.equal(await caption.inputValue(), postText);
    assert.equal(await brand.inputValue(), "Nike");
    assert.equal(productReads.length, 0);
    assert.deepEqual(postBodies, []);
    if (starterReview) {
      const check = button("Check for an exact catalog match");
      const keep = button("Keep starter category");
      const retry = button("Couldn’t check all matches. Retry catalog check.");
      const choose = button("Use catalog match: Air Max 1");
      const hint = page.getByText("This starter suggestion fills the category but doesn’t link a catalog product.", { exact: true });
      assert.equal(optionalCatalogReads, 0, "the local suggestion did not send any lookup");
      await check.press("Enter");
      await retry.waitFor();
      if (starterReviewFocus) await retry.and(page.locator(":focus")).waitFor();
      assert.equal(await choose.count(), 0);
      await hint.waitFor();
      assert.equal(await caption.inputValue(), postText);
      if (process.env.PENCHANT_SMOKE_STUDIO_STARTER_LEDGER_SESSION === "1") {
        assert.equal(starterReviewFeedback, true);
        const publishAfterReturn = process.env.PENCHANT_SMOKE_STUDIO_STARTER_LEDGER_RETURN_PUBLISH === "1";
        const newCaption = "The walnut bench is finally finished.";
        const draft = "Private creator note that must never reach a different account";
        const editor = page.getByRole("textbox", { name: "Your feedback", exact: true });
        const ledger = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
        let privateWrites = 0;
        const observe = (request) => {
          const path = new URL(request.url()).pathname;
          if (path.endsWith("/new_ledger_request_id") || path.endsWith("/accept_ledger_feedback")) privateWrites++;
        };
        page.context().on("request", observe);
        try {
          await button("Report catalog check problem privately").press("Enter");
          await ledger.waitFor();
          await button("I got stuck").press("Enter");
          await editor.fill(draft);
          assert.equal(await editor.inputValue(), draft);
          const control = await page.context().newPage();
          const other = (label) => control.getByRole("button", { name: label, exact: true });
          try {
            await control.goto(origin + "/profile");
            await other("Sign Out").waitFor();
            await other("Sign Out").press("Enter");
            await other("Sign In").waitFor();
            await ledger.waitFor({ state: "hidden" });
            assert.equal(await editor.count(), 0);
            assert.equal(privateWrites, 0);
            await other("Sign In").press("Enter");
            await control.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
            await control.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
            await other("Sign in").press("Enter");
            await control.getByText(commerceBuyerEmail, { exact: true }).waitFor();
            await page.goto(origin + "/upload");
            await caption.waitFor();
            assert.equal(await caption.inputValue(), "");
            assert.equal(await brand.inputValue(), "");
            assert.equal(await button("Report catalog check problem privately").count(), 0);
            assert.equal(await page.getByText(draft, { exact: true }).count(), 0);
            await button("Ledger").press("Enter");
            await ledger.waitFor();
            assert.equal(await editor.inputValue(), "", "the new account receives no old feedback draft");
            await button("Close").press("Enter");
            await ledger.waitFor({ state: "hidden" });
            if (publishAfterReturn) {
              await caption.fill("The second account's unfinished photo caption");
              await other("Sign Out").press("Enter");
              await other("Sign In").waitFor();
              await other("Sign In").press("Enter");
              await control.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
              await control.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
              await other("Sign in").press("Enter");
              await control.getByText(testerEmail, { exact: true }).waitFor();
              await page.goto(origin + "/upload");
              await caption.waitFor();
              assert.notEqual(await caption.inputValue(), "The second account's unfinished photo caption");
              await button("Ledger").press("Enter");
              await ledger.waitFor();
              assert.equal(await editor.inputValue(), "", "the returning creator does not resume the discarded feedback");
              await button("Close").press("Enter");
              await ledger.waitFor({ state: "hidden" });
              await caption.fill(newCaption);
              if (await button("Change selected product").count()) await button("Change selected product").press("Enter");
              await brand.fill("");
              assert.equal(await button("Change selected product").count(), 0);
              const [newPhoto] = await Promise.all([page.waitForEvent("filechooser"), button("Photo Library").press("Enter")]);
              await newPhoto.setFiles({ name: "returning-creator.png", mimeType: "image/png", buffer: fixtureAvatarPng });
              await page.getByText("Photo Ready", { exact: true }).waitFor();
              assert.deepEqual([uploads, postBodies.length], [0, 0], "changing accounts and choosing a photo never publish");
              await button("Publish to Feed").press("Enter");
              await page.getByText("Post saved.", { exact: true }).waitFor();
              assert.deepEqual([uploads, postBodies.length], [1, 1]);
              const [posted] = postBodies;
              assert.equal(posted.title, newCaption);
              assert.equal(posted.user_id, commerceCreatorId);
              assert.equal(posted.catalog_product_id, null);
              assert.equal(posted.catalog_variant_id, null);
              assert.equal(posted.url, null);
              assert.doesNotMatch(JSON.stringify(posted), /Private creator note|second account's unfinished/);
            }
          } finally { await control.close(); }
          assert.equal(privateWrites, 0);
          if (!publishAfterReturn) assert.deepEqual([uploads, postBodies.length], [0, 0]);
        } finally { page.context().off("request", observe); }
        return;
      }
      if (starterReviewFeedback) {
        await reportStarterCatalogCheckProblem(page, { origin, viewerId: commerceCreatorId,
          draftRoundTrip: process.env.PENCHANT_SMOKE_STUDIO_STARTER_LEDGER_DRAFT === "1" });
        await hint.waitFor();
        await shoes.waitFor();
        assert.equal(await caption.inputValue(), postText);
        assert.equal(await brand.inputValue(), "Nike");
        assert.equal(await choose.count(), 0);
        assert.equal(uploads, 0);
        assert.deepEqual(postBodies, []);
      } else {
        assert.equal(await button("Report catalog check problem privately").count(), 0);
      }

      if (cappedReviewViewer) {
        await retry.press("Enter");
        await retry.waitFor();
        await hint.waitFor();
        await shoes.waitFor();
        assert.equal(await choose.count(), 0, "a capped repeat still cannot offer a guessed match");
        assert.equal(await caption.inputValue(), postText);
        assert.deepEqual([uploads, postBodies.length], [0, 0], "only deliberate Publish writes the photo");
      } else {
        starterIndex = "multiple";
        await retry.press("Enter");
        await page.getByText("More than one exact match was found. Change the product to choose one, or keep the starter category.", { exact: true }).waitFor();
        assert.equal(await choose.count(), 0);
        if (starterReviewFocus) await button("Check for an exact catalog match again").and(page.locator(":focus")).waitFor();
        await keep.press("Enter");
        await check.waitFor();
        if (starterReviewFocus) await check.and(page.locator(":focus")).waitFor();
        await hint.waitFor();
        assert.equal(await caption.inputValue(), postText);
        assert.deepEqual(postBodies, []);

        starterIndex = "one";
        await check.press("Enter");
        await choose.waitFor();
        await hint.waitFor();
        if (starterReviewFocus) await button("Check for an exact catalog match again").and(page.locator(":focus")).waitFor();
        assert.equal(uploads, 0);
        assert.deepEqual(postBodies, []);
        await choose.press("Enter");
        await hint.waitFor({ state: "hidden" });
        await shoes.waitFor();
        if (starterReviewFocus) await button("Change selected product").and(page.locator(":focus")).waitFor();
        assert.equal(await caption.inputValue(), postText);
      }
    }
  } else if (starter) {
    await brand.fill(expectedBrand);
    await button("Retry brand suggestions").waitFor();
    await button("Brand suggestion: " + starterBrand).press("Enter");
    await button("Retry product suggestions").waitFor();
    await button("Product suggestion: " + (nestedStarter ? "Clifton 9" : "Air Max 1")).press("Enter");
    await page.getByText("Shoes · Filled from the product", { exact: true }).waitFor();
    await page.getByText("This starter suggestion fills the category but doesn’t link a catalog product.", { exact: true }).waitFor();
  } else if (fallback) {
    await brand.fill(expectedBrand);
    await button("Retry brand suggestions").waitFor();
    assert.equal(await page.getByRole("textbox", { name: "Search products for selected brand" }).count(), 0);
  } else {
    try {
      if (mode === "catalog") await button("Category: Home").press("Enter");
      await brand.fill(moto.name);
      await button("Brand suggestion: " + moto.name).press("Enter");
      await motoEntered;
      await brand.fill(audio.name);
      if (progressive) {
        await pendingBrand;
        await page.getByText("Checking more brands…", { exact: true }).waitFor();
        assert.equal(await button("Retry brand suggestions").count(), 0);
        assert.equal(await caption.inputValue(), postText);
      }
      if (partialWithMatches) {
        const retryBrand = button("Retry brand suggestions");
        await retryBrand.waitFor();
        await page.getByText("Some brand results couldn’t be checked. Retry", { exact: true }).waitFor();
        await button("Brand suggestion: " + audio.name).waitFor();
        assert.equal(await brand.inputValue(), audio.name);
        assert.equal(await caption.inputValue(), postText);
        assert.equal(await button("Report missing brand suggestion privately").count(), 0);
        partialBrandWithMatches = false;
        await retryBrand.press("Enter");
        await retryBrand.waitFor({ state: "hidden" });
      }
      await button("Brand suggestion: " + audio.name).press("Enter");
      releaseBrand();
      const product = button("Product suggestion: " + audioProduct.name + (lookup ? ", DX-42" : ""));
      await product.waitFor();
      releaseMoto();
      assert.equal(await button("Product suggestion: " + motoProduct.name).count(), 0);
      if (lookup) {
        const filter = page.getByRole("textbox", { name: "Search products for selected brand", exact: true });
        await filter.fill("DX-42");
        if (progressive) {
          await pendingProduct;
          await page.getByText("Showing available products while checking the rest of the catalog…", { exact: true }).waitFor();
          assert.equal(await button("Retry product suggestions").count(), 0);
          assert.equal(await button("Change selected product").count(), 0);
          assert.equal(await caption.inputValue(), postText);
          assert.equal(uploads, 0);
          assert.deepEqual(postBodies, []);
        } else {
          await product.waitFor({ state: "hidden" });
        }
        await product.waitFor();
        assert.equal(await button("Product suggestion: " + motoProduct.name).count(), 0);
        if (partialWithMatches) {
          const retryProduct = button("Retry product suggestions");
          await page.getByText("Some product results couldn’t be checked. Retry", { exact: true }).waitFor();
          await product.waitFor();
          assert.equal(await filter.inputValue(), "DX-42");
          assert.equal(await brand.inputValue(), audio.name);
          assert.equal(await caption.inputValue(), postText);
          assert.equal(await button("Change selected product").count(), 0);
          assert.equal(await button("Report missing product suggestion privately").count(), 0);
          assert.equal(uploads, 0);
          assert.deepEqual(postBodies, []);
          partialProductWithMatches = false;
          await retryProduct.press("Enter");
          await retryProduct.waitFor({ state: "hidden" });
          await product.waitFor();
          assert.equal(await filter.inputValue(), "DX-42");
        }
        if (!progressive) {
          await filter.fill("Bench Audio");
          await product.waitFor({ state: "hidden" });
          await product.waitFor();
        }
        assert.equal(await button("Product suggestion: " + motoProduct.name).count(), 0);
        if (progressiveKeyboard) {
          await filter.press("ArrowDown");
          await page.getByText("Product suggestion 1 of 1: " + lookupProduct.name, { exact: true }).waitFor();
          releaseProduct();
          await button("Product suggestion: " + laterProduct.name + ", DX-42").waitFor();
          await page.getByText("Product suggestion 2 of 2: " + lookupProduct.name, { exact: true }).waitFor();
          assert.equal(await button("Change selected product").count(), 0);
          assert.deepEqual(postBodies, []);
          await filter.press("Enter");
          await button("Change selected product").and(page.locator(":focus")).waitFor();
        }
      }
      if (!progressiveKeyboard) await product.press("Enter");
      releaseProduct();
      await page.getByText("Electronics · Filled from the product", { exact: true }).waitFor();
      assert.equal(await brand.inputValue(), audio.name);
      if (lookup) {
        assert.equal(productReads[0], "eq." + moto.id);
        assert.ok(productReads.slice(1).every((id) => id === "eq." + audio.id));
      } else assert.deepEqual(productReads, ["eq." + moto.id, "eq." + audio.id]);
      if (changeBrand) {
        await brand.fill(expectedBrand);
        await page.getByText("Electronics · Filled from the product", { exact: true }).waitFor({ state: "hidden" });
        assert.equal(await page.getByRole("textbox", { name: "Search products for selected brand" }).count(), 0);
        assert.equal(await button("Change selected product").count(), 0);
      }
    } finally {
      releaseBrand();
      releaseProduct();
      releaseMoto();
    }
  }
  assert.equal(await caption.inputValue(), postText);
  if (!photoBarcode && !photoBrand) {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button("Photo Library").press("Enter")]);
    await chooser.setFiles({ name: "photo.png", mimeType: "image/png", buffer: fixtureAvatarPng });
  }
  await page.getByText("Photo Ready", { exact: true }).waitFor();
  await postedPhotoNotice.waitFor();
  if (!photoBarcode && !photoBrand) {
    assert.equal(await button("Read product barcode from photo").count(), 0, "default pilot has no photo scanner");
    assert.equal(await button("Suggest brand and product from photo").count(), 0, "default pilot has no photo suggestions");
  }
  if ((linkedRecovery && !touchSource) || attachLater || cappedOptionalSource) await page.getByRole("textbox", { name: "Where to find it (optional link)", exact: true }).fill(intendedSource);
  if (sourceRecovery || touchSource) {
    const link = page.getByRole("textbox", { name: "Where to find it (optional link)", exact: true });
    const removeLink = button("Remove source link");
    await link.fill("not a valid source link");
    await activate(button("Publish to Feed"));
    const message = page.getByText("Fix or remove the optional source link. Your photo and caption are still here.", { exact: true });
    const error = page.getByText("Enter an HTTP(S) store link, like brand.com/product.", { exact: true });
    await message.waitFor();
    await error.waitFor();
    assert.equal(await link.evaluate((node) => node === document.activeElement), true);
    assert.equal(await link.getAttribute("aria-invalid"), "true");
    assert.ok((await link.getAttribute("aria-describedby")).split(" ").includes(await error.getAttribute("id")));
    assert.equal(await link.inputValue(), "not a valid source link");
    assert.equal(uploads, 0);
    assert.equal(postBodies.length, 0);
    if (correctedSource) await link.fill(intendedSource);
    else {
      if (touchSource) {
        const hitArea = await removeLink.boundingBox();
        assert.ok(hitArea && hitArea.height >= 44 && hitArea.x >= 0 && hitArea.x + hitArea.width <= 321,
          "the link can be removed using one narrow-screen touch target");
      }
      await activate(removeLink);
      await removeLink.waitFor({ state: "hidden" });
      assert.equal(await link.inputValue(), "");
      if (!touchSource) assert.equal(await link.evaluate((node) => node === document.activeElement), true);
      else {
        assert.ok(await page.evaluate(() => window.fixtureStudioTouches) >= 2);
        assert.equal(await brand.inputValue(), expectedBrand);
        await page.getByText("Electronics · Filled from the product", { exact: true }).waitFor();
      }
    }
    await error.waitFor({ state: "hidden" });
    await message.waitFor({ state: "hidden" });
    assert.equal(await link.getAttribute("aria-invalid"), "false");
    assert.equal(await caption.inputValue(), postText);
    await postedPhotoNotice.waitFor();
    assert.equal(uploads, 0, "editing or removing the field does not implicitly upload");
    assert.equal(postBodies.length, 0, "the creator must deliberately publish");
  }
  if (previewDraft && attachLater) {
    await caption.fill("");
    await rehearsePreview(fixtureAvatarPng, "", false);
    await caption.fill(postText);
  }
  if (previewDraft) await rehearsePreview(fixtureAvatarPng, postText, true);
  if (reportCatalogGap) {
    const typedBrand = "Fixture Unlisted Workshop Maker";
    const typedProduct = "Fixture Unlisted Model";
    const feedback = "The brand was missing from catalog suggestions. Fixture-only operator note.";
    const requestId = makeId("8604");
    const missingBrand = button("Report missing brand suggestion privately");
    const missingProduct = button("Report missing product suggestion privately");
    const ledger = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
    const editor = page.getByRole("textbox", { name: "Your feedback", exact: true });
    const product = page.getByRole("textbox", { name: "Search products for selected brand", exact: true });
    let issued = 0;
    const privateReceipts = [];
    await page.route(at("/rest/v1/rpc/new_ledger_request_id"), (route) => {
      issued++;
      return route.fulfill({ status: 200, json: requestId });
    });
    await page.route(at("/rest/v1/rpc/accept_ledger_feedback"), (route) => {
      const payload = route.request().postDataJSON();
      assert.deepEqual(payload, { p_request_id: requestId, p_surface: "post", p_kind: "suggestion", p_body: feedback });
      privateReceipts.push({ id: payload.p_request_id, surface: payload.p_surface, kind: payload.p_kind,
        body: payload.p_body, created_at: "2026-12-20T20:00:00Z" });
      return route.fulfill({ status: 200, json: true });
    });
    await brand.fill(typedBrand);
    const retryBrand = button("Retry brand suggestions");
    await retryBrand.waitFor();
    assert.equal(await missingBrand.count(), 0, "an unavailable lookup is not presented as a missing brand");
    brandGapUnavailable = false;
    await retryBrand.press("Enter");
    await missingBrand.press("Enter");
    await ledger.waitFor();
    assert.equal(await editor.inputValue(), "");
    assert.equal(issued, 0);
    await button("I have a suggestion").press("Enter");
    await editor.fill(feedback);
    await button("Send privately").press("Enter");
    await page.getByText("Feedback sent privately. Thanks for helping improve PENCHANT.", { exact: true }).waitFor();
    await button("Close").press("Enter");
    await ledger.waitFor({ state: "hidden" });
    await missingBrand.and(page.locator(":focus")).waitFor();
    assert.equal(await brand.inputValue(), typedBrand);
    assert.equal(await caption.inputValue(), postText);
    assert.equal(issued, 1);
    const digest = summarizeLedger(privateReceipts, { expected: 1 });
    assert.ok(digest.sectionTopicMentions.some((row) =>
      row.surface === "post" && row.topic === "post-missing-brand-suggestion" && row.suggestion === 1));
    assert.doesNotMatch(JSON.stringify(digest), /Fixture-only operator note|Fixture Unlisted Workshop Maker/);
    await brand.fill(audio.name);
    await button("Brand suggestion: " + audio.name).press("Enter");
    productGap = true;
    partialProductRead = partialCatalogGap;
    await product.fill(typedProduct);
    if (partialCatalogGap) {
      const retryProduct = button("Retry product suggestions");
      await retryProduct.waitFor();
      assert.equal(await missingProduct.count(), 0, "empty results from the available indexes do not prove an item is missing");
      assert.equal(await product.inputValue(), typedProduct);
      assert.equal(await caption.inputValue(), postText);
      partialProductRead = false;
      await retryProduct.press("Enter");
    }
    await missingProduct.press("Enter");
    await ledger.waitFor();
    assert.equal(await editor.inputValue(), "");
    await button("Close").press("Enter");
    await ledger.waitFor({ state: "hidden" });
    await missingProduct.and(page.locator(":focus")).waitFor();
    assert.equal(await product.inputValue(), typedProduct);
    assert.equal(issued, 1, "opening and closing a blank report sends nothing");
    assert.equal(privateReceipts.length, 1);
    assert.equal(uploads, 0);
    assert.equal(postBodies.length, 0);
    assert.equal(await caption.inputValue(), postText);
    await postedPhotoNotice.waitFor();
    await brand.fill("");
    productGap = false;
  }
  if (rejectedTag) {
    const link = page.getByRole("textbox", { name: "Where to find it (optional link)", exact: true });
    const remove = button(starterRetirement ? "Keep starter category without the tag" : "Remove unavailable product tag");
    const expectedRejectedBrand = starterRetirement ? nike.name : audio.name;
    await link.fill(intendedSource);
    await button("Publish to Feed").press("Enter");
    const rejection = rejectedTag === "retired" ? "The selected product tag is no longer available. Your photo and draft are still here."
      : "The post wasn’t saved. Your draft and uploaded photo are still here. You can try publishing again.";
    await page.getByRole("alert").filter({ hasText: rejection }).waitFor();
    assert.equal(uploads, 1);
    assert.equal(postBodies.length, 1);
    assert.equal(await button("Find this post").count(), 0, "a proven rejection is not ambiguous");
    if (verifyDefinitiveMarker) {
      await page.waitForFunction((key) => sessionStorage.getItem(key) === null, publishMarker);
      assert.equal(await button("Publish to Feed").isDisabled(), false);
      assert.equal(await button("Allow another publish attempt").count(), 0);
    }
    assert.equal(await page.getByText(/Synthetic internal diagnostic|products_catalog_product_id_fkey/).count(), 0);
    assert.equal(await caption.inputValue(), postText);
    assert.equal(await brand.inputValue(), expectedRejectedBrand);
    assert.equal(await link.inputValue(), intendedSource);
    assert.equal(await button("Change selected product").count(), 1, "failure cannot silently remove a chosen tag");
    if (rejectedTag === "other") {
      assert.equal(await remove.count(), 0, "unrelated constraints do not blame the optional product tag");
      return;
    }
    await remove.press("Enter");
    await page.getByText(starterRetirement ? "Starter category kept. Nothing was posted." : "Tag removed from the draft. Nothing was posted.", { exact: true }).waitFor();
    await page.getByText("Photo Ready", { exact: true }).waitFor();
    assert.equal(await button("Change selected product").count(), starterRetirement ? 1 : 0);
    if (starterRetirement) {
      await page.getByText("Shoes · Filled from the product", { exact: true }).waitFor();
      await page.getByText("This starter suggestion fills the category but doesn’t link a catalog product.", { exact: true }).waitFor();
    }
    assert.equal(await caption.inputValue(), postText);
    assert.equal(await brand.inputValue(), expectedRejectedBrand);
    assert.equal(await link.inputValue(), intendedSource);
    assert.equal(uploads, 1);
    assert.equal(postBodies.length, 1, "removing the tag does not issue another post");
    await button("Publish to Feed").press("Enter");
    await page.getByText("Post saved.", { exact: true }).waitFor();
    assert.equal(uploads, 1, "the already uploaded photo did not need a second transfer");
    assert.equal(postBodies.length, 2);
    assert.equal(postBodies[1].catalog_product_id, null);
    assert.equal(postBodies[1].catalog_variant_id, null);
    assert.equal(postBodies[1].image_url, postBodies[0].image_url);
    assert.equal(postBodies[1].title, postText);
    assert.equal(postBodies[1].brand, expectedRejectedBrand);
    assert.equal(postBodies[1].url, intendedSource);
    if (starterRetirement) assert.equal(postBodies[1].category, "shoes");
    if (verifyDefinitiveMarker) {
      await page.waitForFunction((key) => sessionStorage.getItem(key) === null, publishMarker);
      await page.reload();
      await button("Publish to Feed").and(page.locator(':not([aria-disabled="true"])')).waitFor();
      assert.equal(await button("Check my posts").count(), 0, "reopening after a known result needs no review");
      assert.equal(await button("Allow another publish attempt").count(), 0);
      assert.equal(uploads, 1);
      assert.equal(postBodies.length, 2, "one deliberate correction followed the definite rejection");
      return;
    }
    if (retiredTagViewerFlow) {
      await page.goto(origin + "/profile");
      await button("Sign Out").press("Enter");
      await button("Sign In").waitFor();
      await page.goto(origin + "/search");
      assert.ok(!postText.toLowerCase().includes(audio.name.toLowerCase()));
      await page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true }).fill(audio.name);
      await button("Filter results to photos").press("Enter");
      await button("Open " + postText).press("Enter");
      await page.waitForURL(origin + "/" + taggedPostId);
      await page.getByRole("heading", { name: postText, exact: true }).waitFor();
      await page.locator(`img[src="${approvedPhoto}"]`).filter({ visible: true }).first().waitFor();
      assert.equal(await button("Show tagged product").count(), 0, "no retired product label is displayed");
      await page.getByText("External site: studio-fixture-source.example.invalid", { exact: true }).waitFor();
      assert.equal(await button("Save product").count(), 1);
      assert.equal(uploads, 1);
      assert.equal(postBodies.length, 2);
    }
    return;
  }
  await activate(button("Publish to Feed"));
  if (storageRejectsFirst) {
    await page.getByText(sizeRecovery
      ? "This post photo is too large to upload. No post was saved. Your draft is still here."
      : "Photo storage rejected the upload (400). No post was saved. Your draft is still here.", { exact: true }).waitFor();
    await page.getByText(sizeRecovery
      ? "Choose a smaller copy of the post photo. Your caption and product details will stay in this draft."
      : "Try a JPEG copy of the same photo. You don't need to retype your caption.", { exact: true }).waitFor();
    assert.equal(uploads, 1);
    assert.equal(postBodies.length, 0);
    assert.equal(await caption.inputValue(), postText);
    assert.equal(await brand.inputValue(), expectedBrand);
    await page.getByText("Electronics · Filled from the product", { exact: true }).waitFor();
    await page.getByText("Photo Ready", { exact: true }).waitFor();
    if (reportRejectedPhoto) {
      const prompt = button("Report upload problem privately");
      const editor = page.getByRole("textbox", { name: "Your feedback", exact: true });
      const heading = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
      const requestId = makeId("8601");
      const typedFeedback = "I got stuck after the photo was rejected.";
      let started = 0;
      let sent = 0;
      const privateReceipts = [];
      await page.route(at("/rest/v1/rpc/new_ledger_request_id"), (route) => {
        assert.match(route.request().headers().authorization ?? "", /local-fixture-not-a-signature/);
        started++;
        return route.fulfill({ status: 200, json: requestId });
      });
      await page.route(at("/rest/v1/rpc/accept_ledger_feedback"), (route) => {
        assert.deepEqual(route.request().postDataJSON(), {
          p_request_id: requestId, p_surface: "post", p_kind: "blocked", p_body: typedFeedback,
        });
        const payload = route.request().postDataJSON();
        privateReceipts.push({ id: payload.p_request_id, surface: payload.p_surface, kind: payload.p_kind,
          body: payload.p_body, created_at: "2026-12-20T20:00:00Z" });
        sent++;
        return route.fulfill({ status: 200, json: true });
      });
      await prompt.press("Enter");
      await heading.waitFor();
      assert.equal(await editor.inputValue(), "");
      assert.equal(sent + started, 0);
      await button("I got stuck").press("Enter");
      await editor.fill(typedFeedback);
      await button("Send privately").press("Enter");
      await page.getByText("Feedback sent privately. Thanks for helping improve PENCHANT.", { exact: true }).waitFor();
      await button("Close").press("Enter");
      await heading.waitFor({ state: "hidden" });
      await prompt.and(page.locator(":focus")).waitFor();
      assert.equal(started, 1);
      assert.equal(sent, 1);
      const report = summarizeLedger(privateReceipts, { expected: 1 });
      assert.ok(report.sectionTopicMentions.some((row) =>
        row.surface === "post" && row.topic === "post-photo-transfer-rejected" && row.blocked === 1));
      assert.ok(!JSON.stringify(report).includes(typedFeedback), "the report keeps the original feedback private");
      assert.ok(!JSON.stringify(report).includes(requestId), "the report never exposes receipt IDs");
      assert.equal(uploads, 1);
      assert.equal(postBodies.length, 0);
      assert.equal(await caption.inputValue(), postText);
      assert.equal(await brand.inputValue(), expectedBrand);
      await page.getByText("Electronics · Filled from the product", { exact: true }).waitFor();
      await page.getByText("Photo Ready", { exact: true }).waitFor();
    } else {
      assert.equal(await button("Report upload problem privately").count(), sourceLedger ? 1 : 0,
        "the upload shortcut follows the Ledger flag even in a separate viewer feedback rehearsal");
    }
    if (makeWebJpegCopy) {
      const makeCopy = button("Make a smaller JPEG copy");
      const make = async () => {
        await makeCopy.press("Enter");
        await page.getByText("Smaller JPEG is ready. Nothing was uploaded.", { exact: true }).waitFor();
        await page.waitForFunction(() => [...document.images].some((img) => img.naturalWidth === 1600));
        assert.equal(await caption.inputValue(), postText);
        assert.equal(await brand.inputValue(), expectedBrand);
        await page.getByText("Electronics · Filled from the product", { exact: true }).waitFor();
        assert.equal(await referenceNotice.count(), 0, "choosing a product keeps the private reference picker collapsed");
        assert.deepEqual([uploads, postBodies.length], [1, 0], "local resizing does not publish or start another upload");
      };
      await make();
      await button("Use original photo").press("Enter");
      await page.getByText("Original photo restored. Nothing was uploaded.", { exact: true }).waitFor();
      await page.waitForFunction(() => [...document.images].some((img) => img.naturalWidth === 1830));
      await make();
      preparedJpegBytes = Buffer.from(await page.evaluate(async () => {
        const preview = [...document.images].find((img) => img.naturalWidth === 1600);
        const uri = preview?.currentSrc || preview?.src;
        if (!uri?.startsWith("data:image/jpeg")) throw new Error("Expected local JPEG preview");
        return [...new Uint8Array(await (await fetch(uri)).arrayBuffer())];
      }));
      assert.deepEqual([...preparedJpegBytes.subarray(0, 3)], [255, 216, 255]);
      assert.notDeepEqual(preparedJpegBytes, originalSizeFixture);
    } else if (labelRetry) {
      const choose = button("Choose a different photo");
      if (touchRecovery) {
        await page.setViewportSize({ width: 320, height: 360 });
        await choose.scrollIntoViewIfNeeded();
        const bounds = await choose.boundingBox();
        assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 321,
          "the recovery control must fit within the narrow view");
      }
      const [retryFile] = await Promise.all([page.waitForEvent("filechooser"), activate(choose)]);
      await retryFile.setFiles({ name: "replacement-post.jpg", mimeType: "image/jpeg", buffer: replacementHero });
      await choose.waitFor({ state: "hidden" });
      if (useTouch) await button("Change photo").waitFor();
      else await button("Change photo").and(page.locator(":focus")).waitFor();
      assert.equal(await caption.inputValue(), postText);
      assert.equal(await brand.inputValue(), expectedBrand);
      await page.getByText("Electronics · Filled from the product", { exact: true }).waitFor();
      assert.deepEqual([uploads, postBodies.length], [1, 0], "picking another file does not retry the write");
    }
    if (previewDraft) await rehearsePreview(replacementHero, postText, false);
    await activate(button("Publish to Feed"));
  }
  await page.getByText((!starterReview || cappedReviewViewer) && (fallback || changeBrand || slowCatalog || photoOnly) ? "Post saved." : "Photo posted with the product tag.", { exact: true }).waitFor();
  assert.equal(uploads, storageRejectsFirst ? 2 : 1);
  assert.equal(postBodies.length, 1);
  if (storageRejectsFirst) {
    assert.notEqual(photoPaths[0], photoPaths[1]);
    assert.equal(new URL(postBodies[0].image_url).pathname, photoPaths[1].replace("/object/", "/object/public/"));
  }
  assert.equal(postBodies[0].title, postText);
  assert.equal(postBodies[0].brand, expectedBrand);
  assert.equal(postBodies[0].price, null);
  assert.equal(postBodies[0].category, manualCategory ? "home" : starter || slowCatalog ? "shoes" : fallback || changeBrand || photoOnly ? "uncategorized" : "electronics");
  assert.equal(postBodies[0].catalog_product_id, starterReview && !cappedReviewViewer ? nikeProduct.id : fallback || changeBrand || slowCatalog || photoOnly
    ? null : manualCategory ? unclassifiedProduct.id : barcodeLookup ? variantCodeProduct.id : photoBrand ? codeProduct.id
    : accentBrand ? accentedProduct.id : audioProduct.id);
  assert.equal(postBodies[0].user_id, commerceCreatorId);
  assert.equal(await brand.inputValue(), "", "a confirmed publish resets the catalog draft");
  assert.equal(await postedPhotoNotice.count(), 0, "a confirmed publish clears the previous photo preview");
  assert.equal(await referenceNotice.count(), 0, "a confirmed publish clears the private reference notice");
  if (cappedReviewViewer) {
    assert.equal(postBodies[0].catalog_variant_id, null);
    assert.equal(postBodies[0].url, cappedOptionalSource ? intendedSource : null);
    assert.ok(optionalCatalogReads >= 2, "the creator tried the incomplete index before choosing to publish");
    await page.goto(origin + "/" + taggedPostId);
    await page.getByRole("heading", { name: postText, exact: true }).waitFor();
    assert.equal(await button("Show tagged product").count(), 0);
    await page.reload();
    await page.getByRole("heading", { name: postText, exact: true }).waitFor();
  }
  if (photoOnly) {
    assert.equal(postBodies[0].url, correctedSource || attachLater ? intendedSource : null);
    if (reportCatalogGap) assert.ok(optionalCatalogReads > 0, "the optional catalogue check did not prevent publishing");
    else assert.equal(optionalCatalogReads, 0, "a photo-only contribution never needs a catalog lookup");
  }
  if (linkedRecovery) {
    assert.equal(postBodies[0].url, touchSource ? null : intendedSource);
    const view = origin + "/" + taggedPostId;
    await page.goto(view);
    await button("Edit Post").waitFor();
    if (touchSource) assert.equal(await button("Open Link").count(), 0, "the first published post has no source");
    await activate(button("Edit Post"));
    await page.waitForURL(origin + "/edit/" + taggedPostId);
    const authorCaption = page.getByRole("textbox", { name: "Caption", exact: true });
    if (!tagOnlyReceipt) await authorCaption.fill(revisedCaption);
    assert.equal(await page.getByRole("textbox", { name: "Price (optional)", exact: true }).count(), 0);
    if (touchSource) {
      const toggle = button("More details (optional)");
      const link = page.getByRole("textbox", { name: "Where to find it (optional link)", exact: true });
      if (await toggle.getAttribute("aria-expanded") === "false") await activate(toggle);
      await link.waitFor();
      assert.equal(await link.inputValue(), "");
      await link.fill(intendedSource);
      assert.equal(savedPost.url, null, "the drafted link is not yet public");
      assert.equal(captionEdits, 0);
    }
    if (tagOnlyReceipt) {
      await button("Remove product tag").press("Enter");
      await button("Undo product tag removal").waitFor();
      assert.equal(await authorCaption.inputValue(), postText);
      assert.equal(savedPost.catalog_product_id, codeProduct.id);
    } else if (detachTag) {
      const authorBrand = page.getByRole("textbox", { name: "Brand (optional)", exact: true });
      const removeTag = button("Remove product tag");
      const undo = button("Undo product tag removal");
      await authorBrand.fill(correctedBrand);
      await button("Save changes").press("Enter");
      await page.getByText("Remove the tagged product before saving a different brand. The photo and source link will stay.", { exact: true }).waitFor();
      assert.equal(captionEdits, 0);
      await removeTag.press("Enter");
      await page.getByText("Tag removed in this draft. Save changes to update your post.", { exact: true }).waitFor();
      await undo.press("Enter");
      await removeTag.waitFor();
      await button("Save changes").press("Enter");
      assert.equal(captionEdits, 0, "undo must keep an otherwise inconsistent tag from being published");
      await removeTag.press("Enter");
      await undo.waitFor();
      assert.equal(await authorCaption.inputValue(), revisedCaption);
      assert.equal(await authorBrand.inputValue(), correctedBrand);
      assert.equal(savedPost.catalog_product_id, codeProduct.id);
      assert.equal(savedPost.url, intendedSource);
      assert.equal(captionEdits, 0);
    }
    if (editSource) {
      const link = page.getByRole("textbox", { name: "Where to find it (optional link)", exact: true });
      const authorBrand = page.getByRole("textbox", { name: "Brand (optional)", exact: true });
      assert.equal(await link.inputValue(), intendedSource);
      await link.fill("not a valid source link");
      await button("Save changes").press("Enter");
      const error = page.getByText("Enter an HTTP(S) store link, like brand.com/product.", { exact: true });
      await error.waitFor();
      assert.equal(await link.evaluate((node) => node === document.activeElement), true);
      assert.equal(captionEdits, 0, "attempting to save invalid fields does not change the existing post");
      await button("Keep current link").press("Enter");
      await error.waitFor({ state: "hidden" });
      assert.equal(await link.inputValue(), intendedSource);
      assert.equal(await link.evaluate((node) => node === document.activeElement), true);
      await button("Remove source link").press("Enter");
      await page.getByText("Link cleared in this draft. Save changes to update your post.", { exact: true }).waitFor();
      assert.equal(await link.inputValue(), "");
      assert.equal(await link.evaluate((node) => node === document.activeElement), true);
      if (!removePublishedSource) {
        await button("Keep current link").press("Enter");
        assert.equal(await link.inputValue(), intendedSource);
      }
      assert.equal(await authorCaption.inputValue(), revisedCaption);
      assert.equal(await authorBrand.inputValue(), expectedBrand);
      assert.equal(savedPost.url, intendedSource);
      assert.equal(captionEdits, 0, "link controls must be draft-only");
    }
    await activate(button("Save changes"));
    if (tagOnlyReceipt) {
      await page.getByText("We couldn’t confirm the post save. Your edits are still here.", { exact: true }).waitFor();
      const matched = page.getByText("The latest post matches your edits. No need to submit again.", { exact: true });
      if (tagOnlyReceipt === "after") {
        await matched.waitFor();
        assert.equal(savedPost.catalog_product_id, null);
        assert.equal(captionEdits, 1);
        await button("Done reviewing").press("Enter");
      } else {
        await page.getByText("The latest post doesn’t match your draft. Review it before choosing whether to save again.", { exact: true }).waitFor();
        assert.equal(await matched.count(), 0, "a tag-only draft still needs review if the attempted write never happened");
        assert.equal(await button("Done reviewing").count(), 0);
        assert.equal(savedPost.catalog_product_id, codeProduct.id);
        assert.equal(captionEdits, 0);
        await button("Keep my edits").press("Enter");
        await button("Undo product tag removal").waitFor();
        await button("Save changes").press("Enter");
      }
      assert.equal(lostTagReceipts, 1);
    }
    if (tagChangesDuringSave) {
      await page.getByText("The current product tag is different. Choose again if you want to remove it.", { exact: true }).waitFor();
      await button("Keep my edits").press("Enter");
      assert.equal(await authorCaption.inputValue(), revisedCaption);
      await button("Save changes").press("Enter");
      await page.getByText("The linked product changed. Review the current tag before removing it.", { exact: true }).waitFor();
      assert.equal(staleTagWrites, 1);
      assert.equal(captionEdits, 0, "review cannot automatically retry a removal against a different tag");
      assert.equal(savedPost.catalog_variant_id, nextVariantId);
      await button("Remove product tag").press("Enter");
      await button("Undo product tag removal").waitFor();
      await button("Save changes").press("Enter");
    }
    await page.waitForURL(view);
    await page.getByRole("heading", { name: tagOnlyReceipt ? postText : revisedCaption, exact: true }).waitFor();
    assert.equal(savedPost.url, removePublishedSource ? null : intendedSource);
    assert.equal(savedPost.brand, detachTag && !tagOnlyReceipt ? correctedBrand : expectedBrand);
    if (detachTag) {
      assert.equal(savedPost.catalog_product_id, null);
      assert.equal(savedPost.catalog_variant_id, null);
      assert.equal(savedPost.category, "electronics");
      assert.equal(await page.getByText("✓ Verified product", { exact: true }).count(), 0);
    }
    assert.equal(captionEdits, 1);
  }
  if (attachLater) {
    const view = origin + "/" + taggedPostId;
    await page.goto(view);
    await button("Edit Post").press("Enter");
    await page.waitForURL(origin + "/edit/" + taggedPostId);
    const add = button("Add product tag");
    const cancelPick = button("Cancel product selection");
    const confirmPick = button("Use this product tag");
    const discardPick = button("Discard proposed product tag");
    const save = button("Save changes");
    const authorCaption = page.getByRole("textbox", { name: "Caption", exact: true });
    const productScope = page.getByRole("textbox", { name: "Search products for selected brand", exact: true });
    const choose = async () => {
      await add.press("Enter");
      const pickerBrand = page.getByRole("textbox", { name: "Brand", exact: true });
      await pickerBrand.fill(audio.name);
      if (partialEditWithMatches) {
        await page.getByText("Some brand results couldn’t be checked. Retry", { exact: true }).waitFor();
      }
      await button("Brand suggestion: " + audio.name).press("Enter");
      await productScope.waitFor();
      if (partialEditWithMatches) {
        await productScope.fill(audioProduct.name);
        await page.getByText("Some product results couldn’t be checked. Retry", { exact: true }).waitFor();
        assert.equal(await productScope.inputValue(), audioProduct.name);
        assert.equal(attachedTags, 0, "partial matches cannot silently edit a published post");
      }
      await button("Product suggestion: " + audioProduct.name).waitFor();
      assert.equal(await button("Product suggestion: " + motoProduct.name).count(), 0, "another brand's product is not offered");
      await button("Product suggestion: " + audioProduct.name).press("Enter");
      await confirmPick.press("Enter");
      await page.getByText(`Tag in this draft: ${audio.name} · ${audioProduct.name}. Save changes to update your post.`, { exact: true }).waitFor();
    };
    await add.press("Enter");
    const pickerBrand = page.getByRole("textbox", { name: "Brand", exact: true });
    await pickerBrand.fill("Unknown Fixture Brand");
    await cancelPick.press("Enter");
    await add.waitFor();
    assert.equal(attachedTags, 0);
    await choose();
    await discardPick.press("Enter");
    await add.waitFor();
    assert.equal(savedPost.catalog_product_id, null);
    assert.equal(attachedTags, 0);
    await choose();
    assert.equal(await authorCaption.inputValue(), postText);
    assert.equal(savedPost.url, intendedSource);
    assert.equal(attachedTags, 0);
    if (attachLater === "retired") await authorCaption.fill(captionAfterTagRetires);
    await save.press("Enter");
    if (attachLater === "retired") {
      await page.getByText("This product tag is no longer available. Discard the proposed tag to save your other edits.", { exact: true }).waitFor();
      assert.equal(savedPost.catalog_product_id, null);
      assert.equal(savedPost.image_url, approvedPhoto);
      assert.equal(savedPost.url, intendedSource);
      assert.equal(savedPost.title, postText);
      assert.equal(await authorCaption.inputValue(), captionAfterTagRetires);
      if (reportRetiredTag) {
        await reportUnavailableProposedProductTag(page, { origin, viewerId: commerceCreatorId });
        assert.equal(await authorCaption.inputValue(), captionAfterTagRetires);
        assert.equal(captionEdits, 0, "reporting the issue does not save the post edit");
        assert.equal(attachedTags, 0);
        assert.equal(uploads, 1);
        assert.equal(savedPost.image_url, approvedPhoto);
        assert.equal(savedPost.url, intendedSource);
        await page.getByText("This product tag is no longer available. Discard the proposed tag to save your other edits.", { exact: true }).waitFor();
      }
      await discardPick.press("Enter");
      await add.waitFor();
      assert.equal(await authorCaption.inputValue(), captionAfterTagRetires);
      assert.equal(captionEdits, 0, "discarding a proposal never saves other edits");
      await save.press("Enter");
      await page.waitForURL(view);
      await page.getByRole("heading", { name: captionAfterTagRetires, exact: true }).waitFor();
      assert.equal(await button("Show tagged product").count(), 0);
      assert.equal(savedPost.url, intendedSource);
      assert.equal(savedPost.image_url, approvedPhoto);
      assert.equal(captionEdits, 1);
      assert.equal(attachedTags, 0);
    } else {
      if (attachLater === "lost-ack") {
        await page.getByText("The latest post matches your edits. No need to submit again.", { exact: true }).waitFor();
        assert.equal(attachedTags, 1);
        await button("Done reviewing").press("Enter");
      }
      await page.waitForURL(view);
      await button("Show tagged product").waitFor();
      assert.equal(savedPost.catalog_product_id, audioProduct.id);
      assert.equal(savedPost.category, "electronics");
      assert.equal(savedPost.title, postText);
      assert.equal(savedPost.url, intendedSource);
      assert.equal(savedPost.image_url, approvedPhoto);
      assert.equal(attachedTags, 1);
    }
  }
  if (unlistedCategoryEdits) {
    const detail = origin + "/" + taggedPostId;
    const form = origin + "/edit/" + taggedPostId;
    const edit = button("Edit Post");
    const category = page.getByRole("textbox", { name: "Category (optional)", exact: true });
    const save = button("Save changes");
    await page.goto(detail);
    for (const [currentCategory, updatedCategory] of [["", "Home"], ["home", ""]]) {
      await edit.press("Enter");
      await page.waitForURL(form);
      await category.waitFor();
      assert.equal(await category.inputValue(), currentCategory);
      await category.fill(updatedCategory);
      await save.press("Enter");
      await page.waitForURL(detail);
      await page.getByRole("heading", { name: postText, exact: true }).waitFor();
    }
    assert.equal(categoryEdits, 2);
    assert.equal(savedPost.category, "uncategorized");
    assert.equal(savedPost.title, postText);
    assert.equal(savedPost.catalog_product_id, null);
    assert.equal(savedPost.brand, "");
    assert.equal(savedPost.price, null);
    assert.equal(savedPost.url, null);
    assert.equal(optionalCatalogReads, 0, "category corrections do not require a catalog lookup");
  }
  if (touchRecovery) assert.ok(await page.evaluate(() => window.fixtureStudioTouches) >= 6,
    "the creator recovered and published with actual synthetic touch events");
  const viewerCaption = attachLater === "retired" ? captionAfterTagRetires
    : linkedRecovery && !tagOnlyReceipt ? revisedCaption : postText;
  if (discovery) {
    if (searchCatalogPartial) viewerCatalogPhase = "missing";
    await page.goto(origin + "/profile");
    await button("Sign Out").press("Enter");
    await button("Sign In").waitFor();
    if (viewerDiscovery && !guestTagTravel) {
      await button("Sign In").press("Enter");
      await page.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await button("Sign in").press("Enter");
      await page.waitForURL(origin + "/profile");
    }
    await page.goto(origin + "/search");
    const search = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
    const discoveryTerm = detachTag ? tagOnlyReceipt ? postText : correctedBrand
      : attachLater === "retired" ? captionAfterTagRetires
        : attachLater ? audioProduct.name : photoOnly || cappedReviewViewer ? postText : codeDiscovery ? codeProduct.name : audioProduct.name;
    if (searchCatalogPartial) {
      const notice = page.getByText("Some product matches couldn’t be checked.", { exact: true });
      const retry = button("Retry product matches");
      const result = button("Open " + viewerCaption);
      const productMatch = joinedDiscovery ? button("Open " + stillTaggedCaption) : result;
      await search.fill("Barcode");
      await button("Filter results to photos").press("Enter");
      await notice.waitFor();
      await page.getByText("No matches in the results checked so far.", { exact: true }).waitFor();
      assert.equal(await result.count(), 0);
      await search.fill(viewerCaption);
      await result.waitFor();
      await notice.waitFor();
      await search.fill(knownAlias);
      await notice.waitFor();
      viewerCatalogPhase = "aliases";
      await retry.press("Enter");
      await productMatch.waitFor();
      await notice.waitFor();
      if (joinedDiscovery) assert.equal(await result.count(), 0, "the alias belongs to the still-tagged photo only");
      const lookupTerm = joinedDiscovery ? codeProduct.name : discoveryTerm;
      await search.fill(lookupTerm);
      await notice.waitFor();
      viewerCatalogPhase = "ready";
      await retry.press("Enter");
      await notice.waitFor({ state: "hidden" });
      await productMatch.waitFor();
      if (joinedDiscovery) assert.equal(await result.count(), 0, "a full refresh cannot reattach the old tag to the edited photo");
      assert.equal(await search.inputValue(), lookupTerm);
      assert.equal(await search.evaluate((node) => node === document.activeElement), true);
    }
    if (searchAfterRemovingHistory) {
      // Keep this on the same live Search tab: the web history is local to
      // the session, not a requirement to persist across a page reload.
      const earlier = "workshop lamp";
      const clearInput = button("Clear search");
      for (const term of [earlier, discoveryTerm]) {
        await search.fill(term);
        await search.press("Enter");
        await clearInput.tap();
        await button("Use recent search: " + term).waitFor();
      }
      await button("Use recent search: " + discoveryTerm).tap();
      await button("Filter results to photos").press("Enter");
      await button("Open " + viewerCaption).waitFor();
      await clearInput.tap();
      await button("Remove " + discoveryTerm).tap();
      await button("Use recent search: " + discoveryTerm).waitFor({ state: "hidden" });
      await button("Use recent search: " + earlier).waitFor();
      await button("Clear all recent searches").tap();
      await button("Use recent search: " + earlier).waitFor({ state: "hidden" });
      assert.equal(await search.inputValue(), "");
      assert.equal(await page.getByRole("alert").filter({ hasText: /recent searches|recent search on this device/ }).count(), 0);
      assert.equal(postBodies.length, 1, "clearing local terms cannot change the published post");
      assert.equal(captionEdits, 1, "clearing local terms cannot edit the added source");
    }
    if (detachTag && !joinedDiscovery) {
      await search.fill("Barcode");
      await button("Filter results to photos").press("Enter");
      await page.getByText("No photos match “barcode”", { exact: true }).waitFor();
      assert.equal(await button("Open " + viewerCaption).count(), 0, "the old catalog product does not describe the corrected photo");
    }
    await search.fill(discoveryTerm);
    await button("Filter results to photos").press("Enter");
    await button("Open " + viewerCaption).press("Enter");
    await page.waitForURL(origin + "/" + taggedPostId);
    await page.getByRole("heading", { name: viewerCaption, exact: true }).waitFor();
    if (attachLater === "retired") {
      assert.equal(await button("Show tagged product").count(), 0);
      assert.equal(savedPost.image_url, approvedPhoto);
    }
    if (photoStoryFirst) {
      const ordered = [
        page.getByRole("img", { name: "Post photo: " + viewerCaption, exact: true }),
        page.getByRole("heading", { name: viewerCaption, exact: true }),
        button("View creator profile"),
        button("Save product"),
        button("Browse brand: Fixture Audio"),
        button("Show tagged product"),
        page.getByRole("heading", { name: "Optional product source", exact: true }),
      ];
      for (const part of ordered) await part.waitFor();
      for (let index = 1; index < ordered.length; index++) {
        const next = await ordered[index].elementHandle();
        assert.ok(await ordered[index - 1].evaluate((first, second) =>
          (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) > 0, next),
          "photo, caption, creator, and Save precede optional product navigation and external source");
      }
      assert.equal(await page.getByText("✓ Verified product", { exact: true }).count(), 0,
        "an optional tag never makes the main post look like a product listing");
      assert.equal(productDetailReads, 0, "seeing the caption and brand does not look up model details");
      assert.equal(await page.getByTestId("listing-main-price").count(), 0);
    }
    if (fullPhotoFrame) {
      const full = button("Show full photo");
      const cropped = button("Use cropped view");
      const photo = page.getByRole("img", { name: "Post photo: " + viewerCaption, exact: true });
      const photoFit = () => photo.evaluate((wrapper) => [...wrapper.querySelectorAll("div")].map((node) =>
        getComputedStyle(node)).find(({ backgroundImage }) => backgroundImage !== "none")?.backgroundSize);
      await full.waitFor();
      const originalHeight = (await photo.boundingBox()).height;
      assert.equal(await photoFit(), "cover");
      assert.equal(await full.getAttribute("aria-expanded"), "false");
      await full.press("Enter");
      await cropped.and(page.locator(":focus")).waitFor();
      assert.equal(await cropped.getAttribute("aria-expanded"), "true");
      assert.equal(await photoFit(), "contain");
      assert.ok((await photo.boundingBox()).height > originalHeight + 100);
      await cropped.press("Enter");
      await full.and(page.locator(":focus")).waitFor();
      assert.equal(await photoFit(), "cover");
      await full.press("Enter");
      await cropped.waitFor();
      const refresh = button("Check optional source link");
      savedPost = { ...savedPost, product_moderation: [{ status: "approved", is_hidden: false, is_blurred: true }] };
      await refresh.press("Enter");
      const covered = button("View anyway");
      await covered.waitFor();
      assert.equal(await full.count(), 0);
      assert.equal(await cropped.count(), 0, "cover invalidates the expanded view");
      await covered.press("Enter");
      assert.equal(await full.count(), 0, "temporary reveal cannot enable the framing tool");
      savedPost = { ...savedPost, product_moderation: [{ status: "approved", is_hidden: false, is_blurred: false }] };
      await refresh.press("Enter");
      await full.waitFor();
      assert.equal(await cropped.count(), 0, "the cleared photo does not inherit expanded state");
      assert.equal(await photoFit(), "cover");
      assert.equal(await button("Open Link").count(), 1);
    }
    if (inspectTaggedProduct) {
      const show = button("Show tagged product");
      const hide = button("Hide tagged product");
      const retry = button("Retry tagged product");
      const detailHeading = page.getByRole("heading", { name: codeProduct.name, exact: true });
      assert.equal(productDetailReads, 0, "tag product details must not fetch before an explicit request");
      assert.equal(await detailHeading.count(), 0);
      await show.press("Enter");
      await page.getByText("Couldn’t check the tagged product.", { exact: true }).waitFor();
      assert.equal(await page.getByText("Unrelated fixture label", { exact: true }).count(), 0);
      await retry.press("Enter");
      try {
        await awaitingDetail;
        await page.getByText("Checking the tagged product…", { exact: true }).waitFor();
        await hide.press("Enter");
        await show.waitFor();
      } finally { releaseDetail(); }
      assert.equal(await detailHeading.count(), 0);
      await show.press("Enter");
      await detailHeading.waitFor();
      await page.getByText("Model: S-42", { exact: true }).waitFor();
      assert.equal(await page.getByText("Model: Late Label", { exact: true }).count(), 0);
      assert.equal(productDetailReads, 3);
      assert.equal(await button("Open Link").count(), 1, "the separate source link is unchanged");
      if (coverTaggedPhoto) {
        const refresh = button("Check optional source link").and(page.locator('[aria-busy="false"]:not([aria-disabled="true"])'));
        await refresh.waitFor();
        savedPost = { ...savedPost, product_moderation: [{ status: "pending", is_hidden: false, is_blurred: false }] };
        await refresh.press("Enter");
        await detailHeading.waitFor({ state: "hidden" });
        assert.equal(await show.count(), 0, "a pending public-looking row cannot open a product disclosure");
        assert.equal(productDetailReads, 3);
        // The tag control can disappear before the whole refresh retires its lock.
        await refresh.waitFor();
        savedPost = { ...savedPost, product_moderation: [{ status: "approved", is_hidden: false, is_blurred: true }] };
        await refresh.press("Enter");
        const covered = button("View anyway");
        await covered.waitFor();
        await detailHeading.waitFor({ state: "hidden" });
        assert.equal(await hide.count(), 0);
        assert.equal(await show.count(), 0);
        assert.equal(productDetailReads, 3, "covering a photo never asks for a name or model");
        await covered.press("Enter");
        assert.equal(await show.count(), 0, "temporary reveal doesn't restore product metadata");
        await refresh.waitFor();
        savedPost = { ...savedPost, product_moderation: [{ status: "approved", is_hidden: false, is_blurred: false }] };
        await refresh.press("Enter");
        await show.waitFor();
        assert.equal(await detailHeading.count(), 0, "a refreshed photo waits for an explicit new request");
        await show.press("Enter");
        await page.getByText("Model: S-43", { exact: true }).waitFor();
        assert.equal(productDetailReads, 4);
      }
      if (browseTaggedPhotos) {
        const more = button("More photos with this tag");
        await more.press("Enter");
        await page.waitForURL((url) => url.pathname === "/tagged/" + codeProduct.id && url.searchParams.get("from") === taggedPostId);
        await page.getByRole("heading", { name: "Photos with this tag", exact: true }).waitFor();
        const expectValidatedReturn = process.env.PENCHANT_SMOKE_TAGGED_GALLERY_SAFE_RETURN === "1";
        if (sparseTagGallery) {
          const gallery = origin + "/tagged/" + codeProduct.id + "?from=" + taggedPostId;
          const instruction = page.getByText("No other photos with this tag yet", { exact: true });
          await instruction.waitFor();
          assert.equal(await button("Open " + pendingName).count(), 0);
          assert.equal(await button("Open " + protectedName).count(), 0);
          assert.equal(await button("Open Link").count(), 0);
          await button("Browse Electronics photos").press("Enter");
          await page.waitForURL((url) => url.pathname === "/category/electronics");
          if (galleryToPrivateList) {
            await button("Open " + viewerCaption).press("Enter");
            await page.waitForURL(origin + "/" + taggedPostId);
            await page.getByRole("heading", { name: viewerCaption, exact: true }).waitFor();
            assert.equal(await button("Organize in private lists").count(), 0,
              "only a deliberately saved photo can be organized");
            await page.goBack();
            await page.waitForURL((url) => url.pathname === "/category/electronics");
          }
          await page.goBack();
          await page.waitForURL((url) => url.pathname === "/tagged/" + codeProduct.id);
          await instruction.waitFor();
          const approvedPost = savedPost;
          savedPost = { ...savedPost, product_moderation: [{ status: "pending", is_hidden: false, is_blurred: false }] };
          await page.goto(gallery);
          await instruction.waitFor();
          assert.equal(await button("Browse Electronics photos").count(), 0,
            "a cached category from an ineligible origin must not guide viewers");
          await button("Browse photos").press("Enter");
          await page.waitForURL(origin + "/search");
          savedPost = approvedPost;
          await page.goto(origin + "/" + taggedPostId);
          await show.waitFor();
          assert.equal(productDetailReads, 3, "the gallery and alternative don't look up product details again");
        } else {
          const other = button("Open " + siblingName);
          await other.waitFor();
          assert.equal(await button("Open " + coveredName).count(), 0);
          assert.equal(await button("Open " + pendingName).count(), 0);
          assert.equal(await button("Open " + protectedName).count(), 0);
          assert.equal(await button("Open " + differentName).count(), 0);
          assert.equal(await button("Open " + viewerCaption).count(), 0);
          assert.equal(await button("Open Link").count(), 0, "a tag collection is not a store");
          if (tagCreatorBoundary) {
            const blocked = button("Open " + blockedName);
            assert.equal(await blocked.count(), 0, "the same exact tag cannot restore a blocked creator’s photo");
            assert.ok(buyerTagBlockReads >= 1);
            assert.equal(blockedPhotoReads, 0);
            const beforeRead = buyerTagBlockReads;
            tagBlockLookupFails = true;
            await page.reload();
            const retryBlocks = button("Retry block check");
            await retryBlocks.waitFor();
            assert.ok(buyerTagBlockReads > beforeRead);
            assert.equal(await other.count(), 0, "other creators stay hidden while block visibility is unknown");
            assert.equal(await blocked.count(), 0);
            assert.equal(blockedPhotoReads, 0);
            if (process.env.PENCHANT_SMOKE_TAGGED_CREATOR_KEYBOARD === "1") {
              const nextRejectedRead = page.waitForResponse((response) => {
                const url = new URL(response.url());
                return url.pathname === "/rest/v1/seller_blocks" && response.request().method() === "GET" &&
                  url.searchParams.get("viewer_id") === "eq." + commerceBuyerId && response.status() === 503;
              });
              await Promise.all([nextRejectedRead, retryBlocks.press("Enter")]);
              await retryBlocks.and(page.locator(":focus")).waitFor();
              assert.equal(await other.count(), 0);
            }
            tagBlockLookupFails = false;
            await retryBlocks.press("Enter");
            await other.waitFor();
            if (process.env.PENCHANT_SMOKE_TAGGED_CREATOR_KEYBOARD === "1") {
              await page.getByRole("heading", { name: "Photos with this tag", exact: true })
                .and(page.locator(":focus")).waitFor();
            }
            assert.equal(await blocked.count(), 0);
            assert.equal(blockedPhotoReads, 0);
          }
          await other.press("Enter");
          await page.waitForURL((url) => url.pathname === "/" + taggedBrowseSiblingFixtureId);
          await page.getByRole("heading", { name: siblingName, exact: true }).waitFor();
          if (adjacentTagPhotos) {
            const next = button("Next photo with this tag");
            const previous = button("Previous photo with this tag");
            await page.getByText("Photo 1 of 2 with this tag", { exact: true }).waitFor();
            assert.equal(await previous.count(), 0);
            await next.press("Enter");
            await page.waitForURL((url) => url.pathname === "/" + anotherTagPhotoId);
            await page.getByRole("heading", { name: anotherTagPhotoName, exact: true }).waitFor();
            if (tagKeyboard) await page.getByRole("heading", { name: anotherTagPhotoName, exact: true })
              .and(page.locator(":focus")).waitFor();
            await page.getByText("Photo 2 of 2 with this tag", { exact: true }).filter({ visible: true }).waitFor();
            assert.equal(await next.count(), 0);
            if (guestTagTravel) {
              if (sourceTagReturn) {
                await page.setViewportSize({ width: 320, height: 570 });
                await page.getByText("External site: old-gallery-source.example.invalid", { exact: true }).waitFor();
                assert.equal(await button("Open Link").count(), 1);
                assert.deepEqual(await page.evaluate(() => window.galleryOpenedUrls), []);
                if (sourceLedger) {
                  await button("Ledger").press("Enter");
                  await button("Sign in to send feedback").waitFor();
                  assert.equal(await page.getByRole("textbox", { name: "Your feedback", exact: true }).count(), 0);
                  assert.equal(await button("Send privately").count(), 0);
                  assert.equal(sourceLedgerMints, 0);
                  await button("Close").press("Enter");
                  await page.getByRole("heading", { name: "PENCHANT Ledger", exact: true }).waitFor({ state: "hidden" });
                }
                if (sourceTagReturn === "guest") {
                  const openedFrom = page.url();
                  await button("Open Link").press("Enter");
                  await page.waitForFunction(() => window.galleryOpenedUrls.length === 1);
                  assert.deepEqual(await page.evaluate(() => window.galleryOpenedUrls), [oldGallerySource]);
                  assert.equal(page.url(), openedFrom, "the photo remains the in-app destination");
                  assert.equal(sourceAttemptCount, 0, "a signed-out source tap does not create an analytics event");
                  assert.equal(await button("Save product").count(), 1);
                  return;
                }
              }
              let saveWrites = 0;
              const trackWrites = (request) => {
                if (new URL(request.url()).pathname === "/rest/v1/product_saves" && request.method() === "POST") saveWrites++;
              };
              page.on("request", trackWrites);
              await button("Save product").press("Enter");
              await page.waitForURL((url) => url.pathname === "/sign-in" &&
                url.searchParams.get("listing") === anotherTagPhotoId &&
                url.searchParams.get("galleryTag") === codeProduct.id &&
                url.searchParams.get("galleryOrigin") === taggedPostId);
              if (sourceTagReturn) {
                // The synthetic creator changes this optional destination while the guest is signing in.
                gallerySource = sourceTagReturn === "changed" ? newGallerySource : null;
              }
              await page.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
              await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
              await button("Sign in").press("Enter");
              if (onboardingTagReturn) {
                const isPhotoSetup = (url) => url.pathname === "/onboarding" &&
                  url.searchParams.get("listing") === anotherTagPhotoId &&
                  url.searchParams.get("galleryTag") === codeProduct.id &&
                  url.searchParams.get("galleryOrigin") === taggedPostId;
                await page.waitForURL(isPhotoSetup);
                await page.reload();
                await page.waitForURL(isPhotoSetup);
                await page.getByText("What are you into?", { exact: true }).waitFor();
                const skip = button("Skip taste setup");
                await skip.press("Enter");
                await page.getByRole("alert").filter({ hasText: "Couldn’t skip setup. Your picks are still here. Try again." }).waitFor();
                assert.ok(isPhotoSetup(new URL(page.url())));
                assert.equal(saveWrites, 0);
                assert.equal(skipAttempts, 1);
                await skip.press("Enter");
              }
              await page.waitForURL((url) => url.pathname === "/" + anotherTagPhotoId);
              if (blockedTagReturn) {
                await page.getByText("Photo unavailable", { exact: true }).filter({ visible: true }).waitFor();
                assert.ok(buyerTagBlockReads > 0, "return is scoped to the signed-in viewer");
                const photoReadsAfterGuest = blockedPhotoReads;
                assert.ok(photoReadsAfterGuest > 0, "the same image was visible to the guest");
                assert.equal(await page.getByRole("heading", { name: anotherTagPhotoName, exact: true }).count(), 0);
                assert.equal(await button("Save product").count(), 0);
                assert.equal(await button("Previous photo with this tag").count(), 0);
                assert.equal(saveWrites, 0);
                await page.goto(origin + "/tagged/" + codeProduct.id + "?from=" + taggedPostId);
                await other.waitFor();
                assert.equal(await button("Open " + anotherTagPhotoName).count(), 0);
                assert.equal(blockedPhotoReads, photoReadsAfterGuest, "signed-in gallery does not re-read the blocked image");
                page.off("request", trackWrites);
                return;
              }
              await page.getByText("Photo 2 of 2 with this tag", { exact: true }).filter({ visible: true }).waitFor();
              await button("Save product").waitFor();
              assert.equal(saveWrites, 0, "sign-in does not save a photo without a fresh tap");
              if (guestTagCollect) {
                const save = button("Save product");
                const receipt = page.waitForResponse((response) => {
                  const request = response.request();
                  return new URL(request.url()).pathname === "/rest/v1/product_saves" &&
                    request.method() === "POST" && request.postDataJSON().product_id === anotherTagPhotoId;
                });
                await save.press("Enter");
                assert.equal((await receipt).status(), 201);
                await button("Remove saved product").waitFor();
                await page.reload();
                await page.getByRole("heading", { name: anotherTagPhotoName, exact: true }).waitFor();
                await button("Remove saved product").waitFor();
                assert.equal(saveWrites, 1, "the returned photo was saved only by the fresh tap");
                const listLabel = "Fixture second gallery photo only";
                let listNameWrites = 0;
                const watchPrivateText = (request) => {
                  if (request.url().includes(encodeURIComponent(listLabel)) || request.postData()?.includes(listLabel)) listNameWrites++;
                };
                page.on("request", watchPrivateText);
                await page.setViewportSize({ width: 320, height: 350 });
                await button("Organize in private lists").press("Enter");
                const sheet = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Organize saved photo", exact: true }) });
                await sheet.getByRole("button", { name: "New list for this photo", exact: true }).press("Enter");
                const field = sheet.getByRole("textbox", { name: "Name for the new private list", exact: true });
                await field.fill(listLabel);
                await sheet.getByRole("button", { name: "Create list and add photo", exact: true }).press("Enter");
                await sheet.getByText("Added to " + listLabel + ".", { exact: true }).waitFor();
                await button("Done organizing").press("Enter");
                await sheet.waitFor({ state: "hidden" });
                await page.goto(origin + "/profile");
                await button("Private lists").press("Enter");
                await button("Open private list: " + listLabel).press("Enter");
                await button("Open " + anotherTagPhotoName).waitFor();
                assert.equal(await button("Open " + viewerCaption).count(), 0,
                  "the launch photo is not added to the return photo's list");
                assert.equal(await button("Open " + siblingName).count(), 0);
                assert.equal(saveWrites, 1, "organizing the photo never issues another Save");
                assert.equal(listNameWrites, 0, "the private list title stays in device storage");
                assert.equal(postBodies.length, 1, "the viewer did not republish");
                page.off("request", watchPrivateText);
                page.off("request", trackWrites);
                return;
              }
              if (onboardingTagReturn) assert.equal(skipAttempts, 2);
              if (sourceTagReturn) {
                assert.deepEqual(await page.evaluate(() => window.galleryOpenedUrls), []);
                assert.equal(sourceAttemptCount, 0, "sign-in did not trigger a source attempt");
                assert.equal(await page.getByText("External site: old-gallery-source.example.invalid", { exact: true }).count(), 0);
                const shortcut = button("Report source link problem privately");
                assert.equal(await shortcut.count(), 0, "a report shortcut is not shown before a failed attempt");
                if (sourceTagReturn === "changed") {
                  if (sourceFailureLedger) await page.evaluate(() => { window.fixtureFailGallerySource = true; });
                  const host = page.getByText("External site: new-gallery-source.example.invalid", { exact: true });
                  await host.waitFor();
                  const action = button("Open Link");
                  const attempt = page.waitForResponse((response) => {
                    const request = response.request();
                    return new URL(response.url()).pathname === "/rest/v1/user_events" &&
                      request.method() === "POST" && request.postDataJSON()?.event_type === "shop_click" &&
                      request.postDataJSON()?.product_id === anotherTagPhotoId;
                  });
                  const [recorded] = await Promise.all([attempt, action.press("Enter")]);
                  assert.equal(recorded.status(), 201);
                  await page.waitForFunction(() => window.galleryOpenedUrls.length === 1);
                  assert.deepEqual(await page.evaluate(() => window.galleryOpenedUrls), [newGallerySource]);
                  assert.equal(sourceAttemptCount, 1, "only the deliberate click was recorded");
                } else {
                  assert.equal(await button("Open Link").count(), 0, "a removed source cannot still be opened");
                  assert.equal(await button("Share store link").count(), 0);
                  assert.deepEqual(await page.evaluate(() => window.galleryOpenedUrls), []);
                }
                  if (sourceLedger) {
                    const opener = sourceFailureLedger ? shortcut : button("Ledger");
                    if (sourceFailureLedger) {
                      await page.getByRole("alert").filter({ hasText: "Couldn’t open the store link. Try again." }).waitFor();
                    }
                    const heading = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
                    await opener.press("Enter");
                    await heading.waitFor();
                    await page.getByText("Feedback about: Photo", { exact: true }).waitFor();
                    const editor = page.getByRole("textbox", { name: "Your feedback", exact: true });
                    assert.equal(await editor.inputValue(), "");
                    assert.equal(sourceLedgerMints, 0);
                    assert.equal(sourceLedgerResponses.length, 0);
                    await button("I got stuck").press("Enter");
                    await editor.fill(sourceFeedback);
                    if (sourceLedgerAccountBoundary) {
                      const otherTab = await page.context().newPage();
                      try {
                        await otherTab.goto(origin + "/profile");
                        await otherTab.getByText(commerceBuyerEmail, { exact: true }).waitFor();
                        await otherTab.getByRole("button", { name: "Sign Out", exact: true }).click();
                        await otherTab.getByRole("button", { name: "Sign In", exact: true }).waitFor();
                        await heading.waitFor({ state: "hidden" });
                        await shortcut.waitFor({ state: "hidden" });
                        await page.getByRole("heading", { name: anotherTagPhotoName, exact: true }).waitFor();
                        assert.equal(await page.getByText(sourceFeedback, { exact: true }).count(), 0);
                        assert.equal(await editor.count(), 0);
                        assert.equal(sourceLedgerMints, 0);
                        assert.equal(sourceLedgerResponses.length, 0);
                        assert.equal(saveWrites, 0);
                        // A guest can try the optional link but cannot report it from a private form.
                        await button("Open Link").press("Enter");
                        await page.getByRole("alert").filter({ hasText: "Couldn’t open the store link. Try again." }).waitFor();
                        assert.equal(await shortcut.count(), 0);
                        assert.equal(sourceAttemptCount, 1, "the guest retry made no signed-in source record");
                        assert.equal(await page.evaluate(() => window.galleryOpenedUrls.length), 2);
                        await button("Ledger").press("Enter");
                        await button("Sign in to send feedback").waitFor();
                        assert.equal(await button("Send privately").count(), 0);
                        assert.equal(await editor.count(), 0);
                        await button("Close").press("Enter");
                        await heading.waitFor({ state: "hidden" });
                        page.off("request", trackWrites);
                        return;
                      } finally {
                        await otherTab.close();
                      }
                    }
                    await button("Send privately").press("Enter");
                    await page.getByText("Feedback sent privately. Thanks for helping improve PENCHANT.", { exact: true }).waitFor();
                    assert.equal(sourceLedgerMints, 1);
                    assert.equal(sourceLedgerResponses.length, 1);
                    const digest = summarizeLedger(sourceLedgerResponses, { expected: 1 });
                    assert.ok(digest.sectionTopicMentions.some((entry) =>
                      entry.surface === "photo" && entry.topic === "external-source" && entry.blocked === 1));
                    for (const privateValue of [sourceFeedback, sourceLedgerRequest, anotherTagPhotoId, oldGallerySource, newGallerySource]) {
                      assert.ok(!JSON.stringify(digest).includes(privateValue));
                    }
                    await button("Close").press("Enter");
                    await heading.waitFor({ state: "hidden" });
                    await opener.and(page.locator(":focus")).waitFor();
                    assert.equal(sourceAttemptCount, sourceFailureLedger ? 1 : 0);
                  }
                assert.equal(saveWrites, 0);
                page.off("request", trackWrites);
                return;
              }
              page.off("request", trackWrites);
            }
            await previous.press("Enter");
            await page.waitForURL((url) => url.pathname === "/" + taggedBrowseSiblingFixtureId);
            await next.waitFor();
            if (tagKeyboard) {
              await page.getByRole("heading", { name: siblingName, exact: true }).and(page.locator(":focus")).waitFor();
              await next.click();
              await page.waitForURL((url) => url.pathname === "/" + anotherTagPhotoId);
              const pointerHeading = page.getByRole("heading", { name: anotherTagPhotoName, exact: true });
              await pointerHeading.waitFor();
              assert.equal(await pointerHeading.evaluate((node) => node === document.activeElement), false);
              await previous.press("Enter");
              await page.waitForURL((url) => url.pathname === "/" + taggedBrowseSiblingFixtureId);
              await page.getByRole("heading", { name: siblingName, exact: true }).and(page.locator(":focus")).waitFor();
            }
          }
          if (tagCreatorBoundary) {
            await button("View creator profile").press("Enter");
            await page.waitForURL((url) => url.pathname === "/seller/" + secondTagCreator);
            await page.goBack();
            await page.waitForURL((url) => url.pathname === "/" + taggedBrowseSiblingFixtureId);
          }
          if (guestTagTravel) {
            // Exact-tag context survived sign-in. The pre-auth stack need not survive.
            await page.goto(origin + "/tagged/" + codeProduct.id + "?from=" + taggedPostId);
            await other.waitFor();
            await page.goto(origin + "/" + taggedPostId);
            await show.waitFor();
          } else {
          await page.goBack();
          await other.and(page.locator(":focus")).waitFor();
          await button("Back from tagged photos").press("Enter");
          if (tagCreatorBoundary) {
            if (expectValidatedReturn) {
              await page.waitForURL(origin + "/" + taggedPostId);
              await show.waitFor();
              assert.equal(await detailHeading.count(), 0, "Back must not reopen optional details");
              for (const ineligible of [makeId("8359"), makeId("8364")]) {
                // Both exist in the synthetic catalogue, but the first has the wrong
                // tag and the second is from the creator blocked by this viewer.
                await page.goto(origin + "/tagged/" + codeProduct.id + "?from=" + ineligible);
                await button("Refresh tagged photos").waitFor();
                await button("Back from tagged photos").press("Enter");
                await page.waitForURL(origin + "/search");
                assert.equal(await page.getByRole("heading", { name: blockedName, exact: true }).count(), 0);
              }
            } else {
              // A full reload did not preserve the in-app route stack. Back uses the safe Search fallback.
              await page.waitForURL(origin + "/search");
            }
            await search.fill(discoveryTerm);
            await button("Filter results to photos").press("Enter");
            await button("Open " + viewerCaption).press("Enter");
            await page.waitForURL(origin + "/" + taggedPostId);
            await show.waitFor();
          } else {
            await page.waitForURL(origin + "/" + taggedPostId);
            await show.and(page.locator(":focus")).waitFor();
          }
          }
          assert.equal(productDetailReads, 3, "visiting more photos does not reopen or re-fetch a hidden disclosure");
        }
      } else {
        await hide.press("Enter");
        await detailHeading.waitFor({ state: "hidden" });
        assert.equal(await show.evaluate((node) => node === document.activeElement), true);
      }
    }
    if (viewerDiscovery) {
      const book = button("Save product");
      const remove = button("Remove saved product");
      const incoming = (response) => new URL(response.url()).pathname === "/rest/v1/product_saves" &&
        response.request().method() === "POST";
      const displayedPhoto = recoveredViewer ? savedPost.image_url : approvedPhoto;
      if (cappedReviewViewer) assert.equal(await button("Show tagged product").count(), 0);
      await page.locator(`img[src="${displayedPhoto}"]`).filter({ visible: true }).first().waitFor();
      if (recoveredViewer) {
        await page.waitForFunction((uri) => [...document.images].some((image) =>
          image.src === uri && image.complete && image.naturalWidth > 0), displayedPhoto);
        assert.ok(publishedPhotoReads > 0, "the viewer read the stored replacement image");
      }
      assert.equal(await button("Open Link").count(), (linkedRecovery && !removePublishedSource) || correctedSource || attachLater || cappedOptionalSource ? 1 : 0,
        "catalog recognition cannot invent a source link");
      assert.equal(await page.getByText("012345678905", { exact: true }).count(), 0);
      const [reject] = await Promise.all([page.waitForResponse(incoming), book.press("Enter")]);
      assert.equal(reject.status(), 503);
      await book.waitFor();
      const [saved] = await Promise.all([page.waitForResponse(incoming), book.press("Enter")]);
      assert.equal(saved.status(), 201);
      await remove.waitFor();
      await page.reload();
      await remove.waitFor();
      await page.getByRole("heading", { name: viewerCaption, exact: true }).waitFor();
      if ((linkedRecovery && !removePublishedSource) || correctedSource || attachLater || cappedOptionalSource) {
        // Capture the destination in the isolated viewer's browser, without
        // following any real network request or changing the app's click event.
        await page.evaluate(() => {
          window.fixtureOpenedSources = [];
          window.open = (url) => { window.fixtureOpenedSources.push(String(url)); return null; };
        });
        await page.getByText("External site: studio-fixture-source.example.invalid", { exact: true }).waitFor();
        const clickReceipt = page.waitForResponse((res) => {
          const request = res.request();
          const url = new URL(request.url());
          return url.pathname === "/rest/v1/user_events" && request.method() === "POST" &&
            request.postDataJSON()?.event_type === "shop_click" &&
            (!cappedOptionalSource || (request.postDataJSON().product_id === taggedPostId &&
              request.postDataJSON().user_id === commerceBuyerId));
        });
        await button("Open Link").press("Enter");
        await clickReceipt;
        assert.deepEqual(await page.evaluate(() => window.fixtureOpenedSources), [intendedSource]);
      } else assert.equal(await button("Open Link").count(), 0);
      if (withdrawCappedSource) {
        async function changeAccount(email) {
          await page.goto(origin + "/profile");
          await button("Sign Out").press("Enter");
          await button("Sign In").press("Enter");
          await page.getByPlaceholder("Email", { exact: true }).fill(email);
          await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
          await button("Sign in").press("Enter");
          await page.waitForURL(origin + "/profile");
        }
        const view = origin + "/" + taggedPostId;
        await changeAccount(testerEmail);
        await page.goto(view);
        await button("Edit Post").press("Enter");
        await page.waitForURL(origin + "/edit/" + taggedPostId);
        const source = page.getByRole("textbox", { name: "Where to find it (optional link)", exact: true });
        await source.waitFor();
        assert.equal(await source.inputValue(), intendedSource);
        await button("Remove source link").press("Enter");
        await button("Save changes").press("Enter");
        await page.waitForURL(view);
        await page.getByRole("heading", { name: viewerCaption, exact: true }).waitFor();
        assert.equal(sourceWithdrawals, 1);
        assert.equal(savedPost.url, null);
        assert.equal(savedPost.catalog_product_id, null);
        assert.equal(savedPost.image_url, displayedPhoto);
        await changeAccount(commerceBuyerEmail);
        await page.goto(view);
        await remove.waitFor();
        await page.getByRole("heading", { name: viewerCaption, exact: true }).waitFor();
        assert.equal(await button("Open Link").count(), 0);
        assert.equal(await button("Show tagged product").count(), 0);
        await page.locator(`img[src="${displayedPhoto}"]`).filter({ visible: true }).first().waitFor();
      }
      assert.equal(uploads, recoveredViewer ? 2 : 1, "discovery and saving do not reupload the creator’s photo");
      if (recoveredViewer) await page.waitForFunction((uri) => [...document.images].some((image) =>
        image.src === uri && image.complete && image.naturalWidth > 0), displayedPhoto);
      if (galleryToPrivateList) {
        const listName = "Fixture workshop shortlist";
        let privateTransfer = 0;
        let extraSaveWrites = 0;
        await page.route((url) => url.origin === origin && (url.pathname.startsWith("/rest/v1/") ||
          url.pathname.startsWith("/functions/v1/")), (route) => {
          const request = route.request();
          if (request.postData()?.includes(listName) || request.url().includes(encodeURIComponent(listName))) privateTransfer++;
          if (new URL(request.url()).pathname === "/rest/v1/product_saves" && request.method() !== "GET") extraSaveWrites++;
          return route.fallback();
        });
        await button("Organize in private lists").press("Enter");
        const dialogue = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Organize saved photo", exact: true }) });
        await dialogue.getByRole("button", { name: "New list for this photo", exact: true }).press("Enter");
        await dialogue.getByRole("textbox", { name: "Name for the new private list", exact: true }).fill(listName);
        await dialogue.getByRole("button", { name: "Create list and add photo", exact: true }).press("Enter");
        await dialogue.getByText("Added to " + listName + ".", { exact: true }).waitFor();
        await button("Done organizing").press("Enter");
        await dialogue.waitFor({ state: "hidden" });
        await remove.waitFor();
        await page.goto(origin + "/profile");
        await button("Private lists").press("Enter");
        await button("Open private list: " + listName).press("Enter");
        await button("Open " + viewerCaption).waitFor();
        assert.equal(extraSaveWrites, 0, "organizing after a confirmed Save never sends another Save");
        assert.equal(privateTransfer, 0, "a private list name never leaves this fixture tab");
      }
    }
    assert.equal(postBodies.length, 1, "discovering the photo never republishes the post");
  }
}
