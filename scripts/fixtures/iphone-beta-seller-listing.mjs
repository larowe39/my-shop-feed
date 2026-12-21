import assert from "node:assert/strict";
import { Buffer } from "node:buffer";

const title = "Offline Seller Listing Fixture";
const brand = "Offline Studio";
export const publishedSellerListingId = "00000000-0000-4000-8000-000000000006";
const listingId = publishedSellerListingId;
const recoveredListingId = "00000000-0000-4000-8000-000000000086";
const sellerId = "00000000-0000-4000-8000-000000000001";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQT1sAAAHNASZwADQdAAAAAElFTkSuQmCC", "base64");
const storageRoot = "/storage/v1/object/product-images";
const productRoot = "/rest/v1/products";
const browserJson = (route, status, json) => route.fulfill({ status, json });

export async function exerciseSellerListing({ page, origin, moderationUnavailable = false, holdReceiptCatalog = false, omitInitialStoreLink = false, keepUnlinked = false, omitBrand = false, omitPrice = false, checkGuestListing = false, exerciseBuyer = null, exercisePublishedShare = null, exerciseStudioLedger = null, ledgerAfterPhotoRejection = false, exercisePendingPhoto = null, assertPublishProgress = false, beforeEditing = null, afterEditing = null, verifyEarlierReceipt = false, switchRecoveryAccount = null, switchReviewAccount = null, extraPublishedPhotos = () => [], photoBytes = png, postTitle = title, revisedTitle = "Offline Seller Listing Updated", category = "fashion", firstCaption = null, revisedCaption = null }) {
  const title = postTitle;
  const draftBrand = omitBrand ? "" : "  " + brand + "  ";
  const counts = { uploads: 0, inserts: 0, published: 0, pending: 0, moderate: 0 };
  const stored = new Set();
  let rejectedFile;
  let simulateUnconfirmed = false;
  let unconfirmedFile;
  let beforeUnconfirmedReply;
  let committedWithoutReceipt;
  let recoveryOwnerAuthorization;
  let exactReceiptReads = 0;
  let releaseInitialReceiptRead;
  const firstReceiptGate = new Promise((resolve) => { releaseInitialReceiptRead = resolve; });
  let observeHeldRead;
  let releaseHeldRead;
  const heldReadObserved = new Promise((resolve) => { observeHeldRead = resolve; });
  const heldReadGate = new Promise((resolve) => { releaseHeldRead = resolve; });
  let receiptConfirmed = false;
  let publishedListing;
  let receiptCatalog = holdReceiptCatalog ? "hold" : "ready";
  let releaseReceiptCatalog;
  const receiptCatalogGate = new Promise((resolve) => { releaseReceiptCatalog = resolve; });
  let editWrites = 0;
  const editedTitle = revisedTitle;
  const editedPrice = omitPrice ? null : "34.50";
  const startingPrice = omitPrice ? null : "29.50";
  const storeUrl = exerciseBuyer ? "https://fixture-store.example.invalid/item?ref=penchant&campaign=buyer"
    : "https://fixture-store.example.invalid/item";
  const storeReminder = "You can add a product link later in Edit Post.";
  const successfulInserts = new Set();
  let releaseUpload;
  const holdFirstUpload = new Promise((resolve) => { releaseUpload = resolve; });
  let releaseFirstInsert;
  const holdFirstInsert = new Promise((resolve) => { releaseFirstInsert = resolve; });
  let releaseReview;
  const holdReview = new Promise((resolve) => { releaseReview = resolve; });
  let releaseReviewQueue;
  const holdReviewQueue = new Promise((resolve) => { releaseReviewQueue = resolve; });
  let observeReviewQueue;
  const reviewQueueObserved = new Promise((resolve) => { observeReviewQueue = resolve; });
  let finishReviewQueue;
  const reviewQueueFinished = new Promise((resolve) => { finishReviewQueue = resolve; });
  const routes = [];
  const route = async (matchesPath, handler) => {
    const match = (url) => url.origin === origin && matchesPath(url.pathname);
    routes.push([match, handler]);
    await page.route(match, handler);
  };

  await route((path) => path.startsWith("/rest/v1/catalog_"), (r) => browserJson(r, 200, []));
  await route((path) => path === storageRoot || path.startsWith(storageRoot + "/"), async (r) => {
    const request = r.request();
    assert.equal(request.method(), "POST");
    const file = decodeURIComponent(new URL(request.url()).pathname.slice(storageRoot.length + 1));
    assert.match(file, new RegExp("^" + sellerId + "/[a-z0-9._-]+$"));
    assert.deepEqual(request.postDataBuffer(), photoBytes, "the selected fixture bytes must reach Storage");
    assert.ok(!stored.has(file), "upload paths cannot overwrite another stored fixture");
    counts.uploads++;
    if (counts.uploads === 1) {
      await holdFirstUpload;
      return browserJson(r, 400, { statusCode: "400", error: "Bad Request", message: "Fixture storage failure" });
    }
    stored.add(file);
    return browserJson(r, 200, { Key: "product-images/" + file });
  });
  await route((path) => path.startsWith("/storage/v1/object/public/product-images/"), (r) =>
    r.fulfill({ status: 200, contentType: "image/png", body: photoBytes }));
  await route((path) => path === productRoot, async (r) => {
    const request = r.request();
    const query = new URL(request.url()).searchParams;
    if (request.method() === "GET") {
      const seller = query.get("user_id");
      const id = query.get("id");
      if (verifyEarlierReceipt && query.get("select") === "id,user_id,image_url") {
        assert.equal(seller, `eq.${sellerId}`);
        assert.equal(query.get("image_url"), `eq.${origin + storageRoot.replace("/object/", "/object/public/") + "/" + unconfirmedFile}`);
        assert.equal(query.get("limit"), "2");
        assert.match(request.headers().authorization ?? "", /local-fixture-not-a-signature/);
        exactReceiptReads++;
        if (exactReceiptReads === 1) {
          // Deliberately hold a matching result beyond the client deadline.
          // The earlier attempt must not win after the viewer begins a retry.
          const heldImage = origin + storageRoot.replace("/object/", "/object/public/") + "/" + unconfirmedFile;
          await firstReceiptGate;
          if (switchRecoveryAccount) return browserJson(r, 503, { message: "Synthetic earlier-post read unavailable" });
          return browserJson(r, 200, [{ id: recoveredListingId, user_id: sellerId, image_url: heldImage }]);
        }
        if (!committedWithoutReceipt) return browserJson(r, 200, []);
        if (switchRecoveryAccount) {
          assert.equal(request.headers().authorization, recoveryOwnerAuthorization);
          const { id: recoveredId, user_id, image_url } = committedWithoutReceipt;
          observeHeldRead();
          await heldReadGate;
          return browserJson(r, 200, [{ id: recoveredId, user_id, image_url }]);
        }
        if (exactReceiptReads === 3) return browserJson(r, 200, [{ id: recoveredListingId, user_id: "synthetic-other-author",
          image_url: committedWithoutReceipt.image_url }]);
        receiptConfirmed = true;
        const { id: recoveredId, user_id, image_url } = committedWithoutReceipt;
        return browserJson(r, 200, [{ id: recoveredId, user_id, image_url }]);
      }
      if (committedWithoutReceipt && seller === `eq.${sellerId}` && !id &&
          request.headers().authorization === recoveryOwnerAuthorization) {
        return browserJson(r, 200, [committedWithoutReceipt]);
      }
      if (publishedListing && !id && !seller && receiptCatalog !== "ready") {
        if (receiptCatalog === "hold") await receiptCatalogGate;
        if (receiptCatalog === "outage") return browserJson(r, 503, { message: "Synthetic receipt catalog outage" });
      }
      if (publishedListing) {
        const authorMatches = (row) => !seller || seller === `eq.${row.user_id}`;
        const recovered = receiptConfirmed && request.headers().authorization === recoveryOwnerAuthorization
          ? [committedWithoutReceipt] : [];
        const posted = [...extraPublishedPhotos(), publishedListing, ...recovered].filter(authorMatches);
        const single = id && posted.find((row) => id === `eq.${row.id}`);
        if (single) return browserJson(r, 200, [single]);
        if (!id && posted.length) {
          const base = await r.fetch({ maxRedirects: 0 });
          assert.equal(base.status(), 200);
          return r.fulfill({ response: base, json: [...await base.json(), ...posted] });
        }
      }
      return r.fallback();
    }
    if (request.method() === "PATCH") {
      assert.ok(publishedListing, "the same record must have been created in this run");
      assert.equal(query.get("id"), `eq.${listingId}`);
      assert.equal(query.get("user_id"), `eq.${sellerId}`);
      if (revisedCaption) assert.equal(query.get("caption"), `eq.${firstCaption}`);
      assert.deepEqual(request.postDataJSON(), {
        ...(editedTitle !== title ? { title: editedTitle } : {}), ...(revisedCaption ? { caption: revisedCaption } : {}), ...(editedPrice === null ? {} : { price: editedPrice }), ...(omitInitialStoreLink && !keepUnlinked ? { url: storeUrl } : {}),
      });
      publishedListing = { ...publishedListing, ...request.postDataJSON() };
      editWrites++;
      return browserJson(r, 200, publishedListing);
    }
    if (request.method() !== "POST") return r.fallback();
    const product = request.postDataJSON();
    const folder = origin + "/storage/v1/object/public/product-images/";
    assert.ok(product.image_url.startsWith(folder));
    const file = decodeURIComponent(product.image_url.slice(folder.length));
    assert.ok(stored.has(file), "insert must reference this attempt’s stored photo");
    assert.deepEqual(product, {
      title, brand: draftBrand.trim(), ...(firstCaption ? { caption: firstCaption } : {}), price: startingPrice, url: keepUnlinked || (omitInitialStoreLink && !simulateUnconfirmed) ? null : storeUrl,
      category, image_url: product.image_url, user_id: sellerId,
      catalog_product_id: null, catalog_variant_id: null,
    });
    counts.inserts++;
    if (simulateUnconfirmed) {
      unconfirmedFile = file;
      if (beforeUnconfirmedReply) {
        // The listing reached storage and committed before the client lost the reply.
        recoveryOwnerAuthorization = request.headers().authorization;
        assert.ok(recoveryOwnerAuthorization, "the recovery-only row belongs to a signed-in synthetic creator");
        committedWithoutReceipt = { ...product, id: recoveredListingId,
          created_at: "2026-12-19T00:00:00.000Z", product_moderation: null };
        await beforeUnconfirmedReply();
      }
      return browserJson(r, 503, { code: "fixture_unconfirmed", message: "Fixture response unavailable" });
    }
    if (counts.inserts === 1) {
      rejectedFile = file;
      if (assertPublishProgress) await holdFirstInsert;
      return browserJson(r, 403, { code: "42501", message: "Fixture listing rejected" });
    }
    assert.equal(file, rejectedFile, "the same stored photo must be reused after confirmed insert rejection");
    successfulInserts.add(file);
    publishedListing = { ...product, id: listingId,
      created_at: "2026-12-19T00:00:00.000Z", product_moderation: null };
    counts.published++;
    return browserJson(r, 201, { id: listingId, catalog_product_id: null, catalog_variant_id: null });
  });
  await route((path) => path === "/rest/v1/product_moderation", async (r) => {
    assert.equal(r.request().method(), "POST");
    assert.deepEqual(r.request().postDataJSON(),
      { product_id: listingId, status: "pending", is_blurred: false, is_hidden: false });
    counts.pending++;
    if (switchReviewAccount) {
      observeReviewQueue();
      await holdReviewQueue;
      try {
        return await browserJson(r, 503, { message: "Fixture pending moderation unavailable" });
      } catch {
        // Sign-out can abort the old account's own pending response.
        return;
      } finally {
        finishReviewQueue();
      }
    }
    return moderationUnavailable
      ? browserJson(r, 503, { code: "fixture_pending_unavailable", message: "Fixture pending moderation unavailable" })
      : r.fulfill({ status: 201 });
  });
  await route((path) => path === "/functions/v1/moderate-product-image", async (r) => {
    assert.equal(r.request().method(), "POST");
    const payload = r.request().postDataJSON();
    assert.equal(payload.productId, listingId);
    assert.equal(payload.imageUrl, origin + "/storage/v1/object/public/product-images/" + [...successfulInserts][0]);
    counts.moderate++;
    if (assertPublishProgress) await holdReview;
    if (firstCaption && !moderationUnavailable) {
      publishedListing.product_moderation = { product_id: listingId, status: "approved", is_hidden: false, is_blurred: false };
    }
    return moderationUnavailable ? browserJson(r, 503, { error: "Fixture moderation unavailable" })
      : browserJson(r, 200, { ok: true });
  });

  const visibleText = (label) => page.getByText(label, { exact: true }).filter({ visible: true });
  const captionInput = page.getByRole("textbox", { name: "Photo caption", exact: true });
  const captionDisclosure = "Anyone who can see this post can read its caption. Leave out personal details.";
  const assertCaptionDisclosure = async (input) => {
    await visibleText(captionDisclosure).waitFor();
    const description = await input.evaluate((field) =>
      field.getAttribute("aria-describedby")?.split(/\s+/).map((id) => document.getElementById(id)?.textContent).join(" "));
    assert.ok(description?.includes(captionDisclosure), "caption visibility is described to assistive technology");
  };
  if (firstCaption) await assertCaptionDisclosure(captionInput);
  const titleInput = page.getByPlaceholder("e.g. The lamp over my workbench");
  const brandInput = page.getByPlaceholder("Add a brand if you know it");
  const priceInput = page.getByPlaceholder("98", { exact: true });
  const storeLink = page.getByPlaceholder("https://example.com/item");
  const publish = visibleText("Publish to Feed");
  const moreDetails = page.getByRole("button", { name: "More details (optional)", exact: true });
  const openDetails = async () => {
    if (await moreDetails.getAttribute("aria-expanded") !== "true") await moreDetails.press("Enter");
    await brandInput.waitFor();
  };
  const waitPost = (path) => page.waitForResponse((res) =>
    new URL(res.url()).origin === origin && path(new URL(res.url()).pathname) &&
    res.request().method() === "POST");
  const photoPost = () => waitPost((path) => path.startsWith(storageRoot + "/"));
  const productPost = () => waitPost((path) => path === productRoot);
  const blocksUnload = () => page.evaluate(() =>
    !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
  const assertDraft = async () => {
    await publish.waitFor();
    assert.equal(await blocksUnload(), true, "a retained draft continues to warn");
    assert.equal(await titleInput.inputValue(), "  " + title + "  ");
    assert.equal(await brandInput.inputValue(), draftBrand);
    if (firstCaption) assert.equal(await captionInput.inputValue(), firstCaption);
    await visibleText("Photo Ready").waitFor();
  };

  try {
    await page.goto(origin + "/upload");
    await visibleText("Post a Photo").waitFor();
    assert.equal(await moreDetails.getAttribute("aria-expanded"), "false");
    assert.equal(await brandInput.count(), 0);
    await openDetails();
    await visibleText("Only add a link if it helps someone find the same thing.").waitFor();
    assert.notEqual(await page.getByRole("textbox", { name: "Where to find it (optional link)", exact: true })
      .getAttribute("aria-required"), "true", "an outbound source remains an optional convenience");
    await publish.click();
    await page.getByText(/Choose or take a photo first\./).filter({ visible: true }).waitFor();
    await visibleText("Post title is required.").waitFor();
    assert.deepEqual(counts, { uploads: 0, inserts: 0, published: 0, pending: 0, moderate: 0 });

    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"), visibleText("Photo Library").click(),
    ]);
    await chooser.setFiles({ name: "listing.png", mimeType: "image/png", buffer: photoBytes });
    await visibleText("Photo Ready").waitFor();
    assert.equal(await blocksUnload(), true, "an unsent photo alone is a draft");
    await titleInput.fill("  " + title + "  ");
    const chooseCategory = page.getByRole("button", {
      name: "Category: " + (category === "home" ? "Home" : "Fashion"), exact: true,
    });
    assert.equal(await chooseCategory.getAttribute("aria-pressed"), "false", "unstarted posts must not silently select a category");
    await publish.click();
    await visibleText("Please choose or specify a category.").waitFor();
    const firstCategory = page.getByRole("button", { name: "Category: Fashion", exact: true });
    assert.equal(await firstCategory.evaluate((element) => document.activeElement === element), true);
    assert.deepEqual(counts, { uploads: 0, inserts: 0, published: 0, pending: 0, moderate: 0 });
    await chooseCategory.click();
    assert.equal(await chooseCategory.getAttribute("aria-pressed"), "true");
    if (firstCaption) await captionInput.fill(firstCaption);
    if (!omitBrand) await brandInput.fill(draftBrand);
    await priceInput.fill(startingPrice ?? "");
    await storeLink.fill(storeUrl.slice("https://".length));
    await priceInput.fill("-10");
    await storeLink.fill("https://name@fixture-store.example.invalid/item");
    await publish.click();
    await visibleText("Enter a price like 29.99, or leave it blank.").waitFor();
    await visibleText("Enter an HTTP(S) store link, like brand.com/product.").waitFor();
    assert.equal(await priceInput.evaluate((node) => node === document.activeElement), true);
    assert.deepEqual(counts, { uploads: 0, inserts: 0, published: 0, pending: 0, moderate: 0 });
    await priceInput.fill(startingPrice ?? "");
    await storeLink.fill(omitInitialStoreLink ? "" : storeUrl.slice("https://".length));
    if (exerciseStudioLedger && !ledgerAfterPhotoRejection) {
      await exerciseStudioLedger({ titleInput, captionInput, brandInput, priceInput, storeLink, moreDetails, publish });
      await assertDraft();
      assert.deepEqual(counts, { uploads: 0, inserts: 0, published: 0, pending: 0, moderate: 0 });
    }

    if (exercisePendingPhoto) {
      await exercisePendingPhoto({ titleInput, captionInput, publish });
      await assertDraft();
      assert.deepEqual(counts, { uploads: 0, inserts: 0, published: 0, pending: 0, moderate: 0 });
    }

    // Deliver repeated presses in one browser turn, while the first Storage response is gated.
    const failedUpload = photoPost();
    await publish.evaluate((label) => {
      const button = label.closest('[role="button"]') ?? label;
      button.click();
      button.click();
    });
    await visibleText("Uploading your photo…").waitFor();
    const progress = page.getByTestId("studio-publish-progress");
    if (assertPublishProgress) {
      assert.equal(await progress.getAttribute("aria-live"), "polite");
      assert.equal(await progress.getByText("Uploading your photo…", { exact: true }).isVisible(), true);
      assert.equal(await visibleText("Post saved.").count(), 0);
    }
    releaseUpload();
    assert.equal((await failedUpload).status(), 400);
    await visibleText("Photo storage rejected the upload (400). No post was saved. Your draft is still here.").waitFor();
    await assertDraft();
    assert.deepEqual(counts, { uploads: 1, inserts: 0, published: 0, pending: 0, moderate: 0 });
    if (exerciseStudioLedger && ledgerAfterPhotoRejection) {
      await exerciseStudioLedger({ titleInput, captionInput, brandInput, priceInput, storeLink, moreDetails, publish });
      await assertDraft();
      assert.deepEqual(counts, { uploads: 1, inserts: 0, published: 0, pending: 0, moderate: 0 },
        "reporting the rejection must not re-upload or publish the draft");
    }

    const firstInsert = productPost();
    await publish.click();
    if (assertPublishProgress) {
      await progress.getByText("Photo uploaded. Saving your post…", { exact: true }).waitFor();
      assert.equal(await page.getByRole("button", { name: "Publish to Feed", exact: true }).isDisabled(), true);
      assert.equal(await visibleText("Post saved.").count(), 0, "an uploaded image is not a saved post");
      assert.equal(counts.pending + counts.moderate, 0);
      releaseFirstInsert();
    }
    const rejected = await firstInsert;
    assert.equal(rejected.status(), 403);
    await visibleText("The post wasn’t saved. Your draft and uploaded photo are still here. You can try publishing again.").waitFor();
    await assertDraft();
    assert.deepEqual(counts, { uploads: 2, inserts: 1, published: 0, pending: 0, moderate: 0 });

    // A saved listing is not a failed publish if either moderation follow-up
    // is unavailable. Exercise both failures without using hosted services.
    const createdResponse = productPost();
    const pendingResponse = switchReviewAccount ? null : waitPost((path) => path === "/rest/v1/product_moderation");
    const moderatedResponse = switchReviewAccount ? null : waitPost((path) => path === "/functions/v1/moderate-product-image");
    await publish.click();
    if (switchReviewAccount) {
      assert.equal((await createdResponse).status(), 201);
      await visibleText("Post saved.").waitFor();
      await visibleText("Checking photo review…").waitFor();
      await reviewQueueObserved;
      await switchReviewAccount(async () => {
        releaseReviewQueue();
        await reviewQueueFinished;
      }, { titleInput, postTitle: title });
      assert.deepEqual(counts, { uploads: 2, inserts: 2, published: 1, pending: 1, moderate: 0 });
      return;
    }
    if (assertPublishProgress) {
      await visibleText("Post saved.").waitFor();
      await visibleText("Checking photo review…").waitFor();
      assert.equal(await page.getByRole("button", { name: "View your post", exact: true }).isEnabled(), true);
      releaseReview();
    }
    const [created, pending, moderated] = await Promise.all([createdResponse, pendingResponse, moderatedResponse]);
    assert.equal(created.status(), 201);
    assert.equal(pending.status(), moderationUnavailable ? 503 : 201);
    assert.equal(moderated.status(), moderationUnavailable ? 503 : 200);
    for (const response of [pending, moderated]) await response.finished();
    await publish.waitFor();
    await visibleText("Post saved.").waitFor();
    if (assertPublishProgress) {
      assert.equal(await progress.innerText(), "");
      assert.deepEqual(counts, { uploads: 2, inserts: 2, published: 1, pending: 1, moderate: 1 });
    }
    await visibleText(moderationUnavailable
      ? "Couldn’t confirm photo review. Your post is saved. You don’t need to publish again."
      : "Photo visibility can change after review.").waitFor();
    assert.equal(await visibleText(storeReminder).count(), 0, "a post without a store link is complete");
    assert.equal(await blocksUnload(), false, "successful publish removes the warning");
    assert.equal(await titleInput.inputValue(), "");
    assert.equal(await moreDetails.getAttribute("aria-expanded"), "false", "a fresh draft starts with optional details collapsed");
    assert.equal(await brandInput.count(), 0);
    await visibleText("Choose a Photo").waitFor();
    const viewPublished = page.getByRole("button", { name: "View your post", exact: true });
    await viewPublished.waitFor({ timeout: 5000 });
    await viewPublished.press("Enter");
    await page.waitForURL(`${origin}/${listingId}`);
    if (holdReceiptCatalog) {
      await visibleText("Loading product…").waitFor();
      assert.equal(await visibleText("Photo unavailable").count(), 0);
      receiptCatalog = "outage";
      releaseReceiptCatalog();
      await page.getByRole("alert").filter({ hasText: "Couldn’t load this listing right now." }).waitFor();
      assert.equal(await visibleText("Photo unavailable").count(), 0);
      assert.equal(counts.published, 1, "a failed catalog read does not invalidate the confirmed publish");
      receiptCatalog = "ready";
      await page.getByRole("button", { name: "Retry listing", exact: true }).press("Enter");
    }
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    if (firstCaption) await visibleText(firstCaption).waitFor();
    await page.getByRole("button", { name: "Edit Post", exact: true }).waitFor();
    await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
    await page.waitForURL(`${origin}/upload`);
    await visibleText("Post saved.").waitFor();
    await viewPublished.waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "View your post",
      null, { timeout: 4500 });
    assert.deepEqual(counts, { uploads: 2, inserts: 2, published: 1, pending: 1, moderate: 1 });

    const viewListings = page.getByRole("button", { name: "View my posts", exact: true });
    const viewFeed = page.getByRole("button", { name: "View feed", exact: true });
    for (const control of [viewPublished, viewListings, viewFeed]) {
      const box = await control.boundingBox();
      assert.ok(box && box.height >= 44 && box.width >= 44);
    }
    await viewListings.click();
    await page.waitForURL(`${origin}/seller/${sellerId}`);
    const listingUrl = `${origin}/${listingId}`;
    const editUrl = `${origin}/edit/${listingId}`;
    const publishedPhoto = publishedListing.image_url;
    await visibleText(title).click();
    await page.waitForURL(listingUrl);
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    if (omitInitialStoreLink) {
      assert.equal(await page.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
      assert.equal(await page.getByRole("button", { name: "No Link", exact: true }).count(), 0);
    }
    if (omitPrice) {
      assert.equal(publishedListing.price, null);
      assert.equal(await page.getByTestId("listing-main-price").count(), 0);
    }
    if (omitBrand) {
      assert.equal(publishedListing.brand, "");
      assert.equal(await page.getByRole("button", { name: /^Browse brand:/ }).count(), 0);
    }
    if (beforeEditing) await beforeEditing({ post: { ...publishedListing }, photoBytes });
    await visibleText("Edit Post").click();
    await page.waitForURL(editUrl);
    const existingTitle = page.getByPlaceholder("Title", { exact: true });
    const existingPrice = page.getByPlaceholder("Price (optional)", { exact: true });
    assert.equal(await existingTitle.inputValue(), title);
    const editDetails = page.getByRole("button", { name: "More details (optional)", exact: true });
    if (await editDetails.getAttribute("aria-expanded") === "false") {
      assert.equal(await existingPrice.count(), 0);
      await editDetails.press("Enter");
    }
    assert.equal(await existingPrice.inputValue(), startingPrice ?? "");
    const existingBrand = page.getByPlaceholder("Brand (optional)", { exact: true });
    assert.equal(await existingBrand.inputValue(), draftBrand.trim());
    assert.notEqual(await existingBrand.getAttribute("aria-required"), "true");
    await existingTitle.fill(editedTitle);
    if (revisedCaption) {
      const existing = page.getByPlaceholder("Photo caption (optional)", { exact: true });
      await assertCaptionDisclosure(existing);
      assert.equal(await existing.inputValue(), firstCaption);
      await existing.fill(revisedCaption);
    }
    if (editedPrice !== null) await existingPrice.fill(editedPrice);
    if (omitInitialStoreLink) {
      const url = page.getByPlaceholder("Where to find it (optional link)", { exact: true });
      assert.equal(await url.inputValue(), "");
      if (!keepUnlinked) await url.fill(storeUrl);
    }
    const [editReply] = await Promise.all([
      page.waitForResponse((reply) => new URL(reply.url()).pathname === productRoot &&
        reply.request().method() === "PATCH"),
      page.getByRole("button", { name: "Save changes", exact: true }).click(),
    ]);
    assert.equal(editReply.status(), 200);
    await page.waitForURL(listingUrl);
    await visibleText(editedTitle).waitFor();
    if (revisedCaption) await visibleText(revisedCaption).waitFor();
    if (keepUnlinked) {
      assert.equal(publishedListing.url, null);
      assert.equal(await page.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
    } else await page.getByRole("button", { name: "Open Link", exact: true }).waitFor();
    assert.equal(publishedListing.image_url, publishedPhoto);
    assert.equal(editWrites, 1);
    assert.equal(counts.uploads, 2, "a title/price edit must not upload the photo again");
    await page.getByRole("button", { name: "Back from listing", exact: true }).click();
    await page.waitForURL(`${origin}/seller/${sellerId}`);
    await visibleText(editedTitle).waitFor();
    await page.getByRole("button", { name: "Back from creator", exact: true }).click();
    await page.waitForURL(`${origin}/upload`);
    await visibleText("Post saved.").waitFor();
    assert.equal(await visibleText(storeReminder).count(), 0, "returning from an edit must not prompt for commerce metadata");
    assert.equal(await titleInput.inputValue(), "");
    await visibleText("Choose a Photo").waitFor();
    assert.deepEqual(counts, { uploads: 2, inserts: 2, published: 1, pending: 1, moderate: 1 });

    // Pressing Publish after the success is visible validates a new, empty
    // draft. It must not replay the already confirmed listing or its photo.
    await publish.click();
    await visibleText("Check the highlighted fields before publishing.").waitFor();
    assert.deepEqual(counts, { uploads: 2, inserts: 2, published: 1, pending: 1, moderate: 1 });

    // A transport error could mean a committed write. Neither an impatient
    // tap nor looking at the seller page may automatically submit this draft.
    simulateUnconfirmed = true;
    await openDetails();
    assert.equal(await brandInput.inputValue(), "");
    await titleInput.fill("  " + title + "  ");
    await chooseCategory.click();
    if (firstCaption) await captionInput.fill(firstCaption);
    if (!omitBrand) await brandInput.fill(draftBrand);
    await priceInput.fill(startingPrice ?? "");
    if (!keepUnlinked) await storeLink.fill(storeUrl.slice("https://".length));
    const [nextChooser] = await Promise.all([
      page.waitForEvent("filechooser"), visibleText("Photo Library").click(),
    ]);
    await nextChooser.setFiles({ name: "listing.png", mimeType: "image/png", buffer: photoBytes });
    await visibleText("Photo Ready").waitFor();
    const publishControl = page.getByRole("button", { name: "Publish to Feed", exact: true });
    const [unknownWrite] = await Promise.all([productPost(), publishControl.press("Enter")]);
    assert.equal(unknownWrite.status(), 503);
    await visibleText("Couldn’t confirm whether your post was published. Check your profile before posting again.").waitFor();
    assert.equal(await viewPublished.count(), 0, "an unconfirmed publish does not advertise a confirmed listing");
    assert.ok(stored.has(unconfirmedFile));
    await assertDraft();

    const checkListings = page.getByRole("button", { name: "Check my posts", exact: true });
    const findThisPost = page.getByRole("button", { name: "Find this post", exact: true });
    assert.equal(await publishControl.isDisabled(), true);
    assert.equal(await checkListings.evaluate((node) => node === document.activeElement), true);
    if (verifyEarlierReceipt) {
      const earlierRead = page.waitForRequest((request) => request.method() === "GET" &&
        new URL(request.url()).searchParams.get("select") === "id,user_id,image_url");
      let lateReply;
      try {
        await findThisPost.press("Enter");
        const firstRequest = await earlierRead;
        await visibleText("Checking…").waitFor();
        await findThisPost.evaluate((button) => { button.click(); button.click(); });
        // A disabled read control can lose focus while the request is pending.
        if (switchRecoveryAccount) releaseInitialReceiptRead();
        else lateReply = page.waitForResponse((response) => response.request().method() === "GET" &&
          new URL(response.url()).searchParams.get("select") === "id,user_id,image_url" &&
          response.request() === firstRequest);
        await visibleText("Couldn’t check this post. Your draft is still here.").waitFor({ timeout: 12_000 });
        await findThisPost.and(page.locator(":focus")).waitFor();
        assert.equal(exactReceiptReads, 1, "repeated activation while checking does not create a second read");
        assert.equal(await publishControl.isDisabled(), true);
        await findThisPost.press("Enter");
        await visibleText("Still unconfirmed. Not finding it does not mean it wasn’t published.").waitFor();
      } finally {
        releaseInitialReceiptRead();
      }
      if (lateReply) {
        const reply = await lateReply;
        assert.equal(reply.status(), 200, "the original matching response really arrived late");
        await reply.finished();
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await visibleText("Still unconfirmed. Not finding it does not mean it wasn’t published.").waitFor();
      }
      assert.equal(await page.getByRole("button", { name: "View earlier post", exact: true }).count(), 0);
      assert.deepEqual(counts, { uploads: 3, inserts: 3, published: 1, pending: 1, moderate: 1 });
      await assertDraft();
    }

    assert.equal(await publishControl.isDisabled(), true);
    await publishControl.evaluate((button) => button.click());
    await checkListings.press("Enter");
    await page.waitForURL(`${origin}/seller/${sellerId}`);
    await page.getByRole("button", { name: "Back from creator", exact: true }).click();
    await page.waitForURL(`${origin}/upload`);
    assert.equal(await publishControl.isDisabled(), true);
    await assertDraft();
    assert.deepEqual(counts, { uploads: 3, inserts: 3, published: 1, pending: 1, moderate: 1 });
    const askDiscard = page.getByRole("button", { name: "Discard this local draft", exact: true });
    const confirmDiscard = page.getByRole("heading", { name: "Discard the draft on this device?", exact: true });
    const keepDraft = page.getByRole("button", { name: "Keep this draft", exact: true });
    const discardDraft = page.getByRole("button", { name: "Discard draft", exact: true });
    await askDiscard.press("Enter");
    await confirmDiscard.waitFor();
    assert.equal(await keepDraft.evaluate((node) => node === document.activeElement), true);
    for (const control of [keepDraft, discardDraft]) {
      const box = await control.boundingBox();
      assert.ok(box && box.height >= 44 && box.width >= 44);
    }
    await keepDraft.press("Enter");
    await confirmDiscard.waitFor({ state: "detached" });
    assert.equal(await askDiscard.evaluate((node) => node === document.activeElement), true);
    await assertDraft();
    assert.equal(await publishControl.isDisabled(), true);
    assert.deepEqual(counts, { uploads: 3, inserts: 3, published: 1, pending: 1, moderate: 1 });

    const allowRetry = page.getByRole("button", { name: "Allow another publish attempt", exact: true });
    const retryWarning = page.getByRole("heading", { name: "Allow publishing again?", exact: true });
    const keepLocked = page.getByRole("button", { name: "Keep publishing locked", exact: true });
    const unlockPublish = page.getByRole("button", { name: "Unlock Publish", exact: true });
    await allowRetry.press("Enter");
    await retryWarning.waitFor();
    assert.equal(await keepLocked.evaluate((node) => node === document.activeElement), true);
    assert.equal(await publishControl.isDisabled(), true);
    assert.deepEqual(counts, { uploads: 3, inserts: 3, published: 1, pending: 1, moderate: 1 });
    await keepLocked.press("Enter");
    await retryWarning.waitFor({ state: "detached" });
    assert.equal(await allowRetry.evaluate((node) => node === document.activeElement), true);
    assert.equal(await publishControl.isDisabled(), true);
    await allowRetry.press("Enter");
    await retryWarning.waitFor();
    await unlockPublish.press("Enter");
    assert.equal(await publishControl.isDisabled(), false);
    assert.equal(await publishControl.evaluate((node) => node === document.activeElement), true);
    await assertDraft();
    assert.deepEqual(counts, { uploads: 3, inserts: 3, published: 1, pending: 1, moderate: 1 });
    let replyRequested;
    const requested = new Promise((resolve) => { replyRequested = resolve; });
    let releaseReply;
    const canReply = new Promise((resolve) => { releaseReply = resolve; });
    beforeUnconfirmedReply = () => { replyRequested(); return canReply; };
    const unknownAgain = productPost();
    const uploadTab = page.getByRole("tab", { name: /Upload$/ });
    try {
      await publishControl.press("Enter");
      await requested;
      await uploadTab.focus();
    } finally {
      releaseReply();
      beforeUnconfirmedReply = undefined;
    }
    assert.equal((await unknownAgain).status(), 503);
    await checkListings.waitFor();
    assert.equal(await uploadTab.evaluate((node) => node === document.activeElement), true);
    if (switchRecoveryAccount) {
      const readReply = page.waitForResponse((response) => response.request().method() === "GET" &&
        new URL(response.url()).searchParams.get("select") === "id,user_id,image_url");
      await findThisPost.press("Enter");
      await heldReadObserved;
      await visibleText("Checking…").waitFor();
      await switchRecoveryAccount(async () => {
        releaseHeldRead();
        const reply = await readReply;
        assert.equal(reply.status(), 200, "the previous account's authorized response arrived late");
        assert.deepEqual(await reply.json(), [{ id: recoveredListingId, user_id: sellerId,
          image_url: committedWithoutReceipt.image_url }]);
      }, { titleInput, postTitle: title });
      assert.equal(exactReceiptReads, 3, "the new account did not replay the owner's lookup");
      assert.deepEqual(counts, { uploads: 3, inserts: 4, published: 1, pending: 1, moderate: 1 });
      return;
    }
    if (verifyEarlierReceipt) {
      await findThisPost.press("Enter");
      await visibleText("Couldn’t check this post. Your draft is still here.").waitFor();
      assert.equal(await publishControl.isDisabled(), true, "a mismatched result is not proof of the creator's post");
      await findThisPost.press("Enter");
      await visibleText("Found your earlier post. Nothing was posted again.").waitFor();
      const viewEarlier = page.getByRole("button", { name: "View earlier post", exact: true });
      assert.equal(await page.getByRole("button", { name: "Allow another publish attempt", exact: true }).count(), 0);
      assert.equal(await publishControl.isDisabled(), true);
      assert.equal(exactReceiptReads, 4);
      await assertDraft();
      await viewEarlier.press("Enter");
      await page.waitForURL(origin + "/" + recoveredListingId);
      await page.getByRole("heading", { name: title, exact: true }).waitFor();
      await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
      await page.waitForURL(origin + "/upload");
      await assertDraft();
      assert.deepEqual(counts, { uploads: 3, inserts: 4, published: 1, pending: 1, moderate: 1 });
    }
    await checkListings.press("Enter");
    await page.waitForURL(`${origin}/seller/${sellerId}`);
    await page.getByRole("heading", { name: "Your posts", exact: true }).waitFor();
    const recovered = page.getByRole("button", { name: `Open ${title}`, exact: true });
    await recovered.waitFor();
    assert.equal(await recovered.count(), 1, "a committed listing can be found without posting again");
    assert.deepEqual(counts, { uploads: 3, inserts: 4, published: 1, pending: 1, moderate: 1 });
    await page.getByRole("button", { name: "Back from creator", exact: true }).click();
    await page.waitForURL(`${origin}/upload`);
    assert.equal(await publishControl.isDisabled(), true);
    const finishReview = verifyEarlierReceipt ? page.getByRole("button", { name: "Start another post", exact: true }) : askDiscard;
    const finishReviewHeading = verifyEarlierReceipt ? page.getByRole("heading", { name: "Start a new photo draft?", exact: true }) : confirmDiscard;
    const confirmFinishReview = verifyEarlierReceipt ? page.getByRole("button", { name: "Start new draft", exact: true }) : discardDraft;
    await finishReview.press("Enter");
    await finishReviewHeading.waitFor();
    assert.equal(await keepDraft.evaluate((node) => node === document.activeElement), true);
    await confirmFinishReview.press("Enter");
    await finishReviewHeading.waitFor({ state: "detached" });
    const picker = page.getByRole("button", { name: "Photo Library", exact: true });
    assert.equal(await picker.evaluate((node) => node === document.activeElement), true);
    assert.equal(await titleInput.inputValue(), "");
    assert.equal(await blocksUnload(), false, "confirmed discard removes the warning");
    assert.equal(await moreDetails.getAttribute("aria-expanded"), "false", "a fresh draft starts with optional details collapsed");
    assert.equal(await brandInput.count(), 0);
    assert.equal(await publishControl.isDisabled(), false);
    await visibleText("Choose a Photo").waitFor();
    assert.ok(stored.has(unconfirmedFile), "discard must not delete the committed listing photo");
    assert.deepEqual(counts, { uploads: 3, inserts: 4, published: 1, pending: 1, moderate: 1 });

    // A fresh page must read the edited listing from the fixture, not merely
    // keep the in-memory value from the previous Save.
    await page.goto(listingUrl);
    await visibleText(editedTitle).waitFor();
    if (omitPrice) assert.equal(await page.getByTestId("listing-main-price").count(), 0);
    else await visibleText("$34.50").waitFor();
    await page.getByText("Edit Post", { exact: true }).waitFor();
    assert.equal(editWrites, 1);
    assert.equal(publishedListing.image_url, publishedPhoto);
    assert.deepEqual(counts, { uploads: 3, inserts: 4, published: 1, pending: 1, moderate: 1 });

    if (afterEditing) await afterEditing({ post: { ...publishedListing }, photoBytes });
    if (exercisePublishedShare) await exercisePublishedShare({ post: { ...publishedListing }, photoBytes });

    if (checkGuestListing) {
      await page.goto(origin + "/profile");
      await page.getByText("Sign Out", { exact: true }).click();
      await page.getByRole("button", { name: "Sign In", exact: true }).waitFor();
      if (category === "home") {
        await page.goto(origin + "/categories");
        await page.getByRole("button", { name: "Browse Home category", exact: true }).press("Enter");
        await page.waitForURL(origin + "/category/home");
        await page.getByRole("button", { name: `Open ${editedTitle}`, exact: true }).waitFor();
      }
      await page.goto(origin + "/search");
      const search = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      await search.fill(editedTitle);
      await page.getByRole("button", { name: `Open ${editedTitle}`, exact: true }).press("Enter");
      await page.waitForURL(listingUrl);
      await page.getByRole("heading", { name: editedTitle, exact: true }).waitFor();
      if (revisedCaption) await visibleText(revisedCaption).waitFor();
      if (omitPrice) assert.equal(await page.getByTestId("listing-main-price").count(), 0);
      else await visibleText("$34.50").waitFor();
      assert.equal(await page.getByRole("button", { name: "Edit Post", exact: true }).count(), 0);
      if (exerciseBuyer) {
        await exerciseBuyer({ listingUrl, editedTitle, storeUrl, imageUrl: publishedListing.image_url, caption: revisedCaption });
        assert.equal(editWrites, 1);
        assert.deepEqual(counts, { uploads: 3, inserts: 4, published: 1, pending: 1, moderate: 1 });
        return;
      }
      // Never contact a store: this is an isolated synthetic HTTP target.
      const store = (url) => url.href === storeUrl;
      await page.context().route(store, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>Fixture Store</title>" }));
      try {
        const [tab] = await Promise.all([
          page.waitForEvent("popup"),
          page.getByRole("button", { name: "Open Link", exact: true }).click(),
        ]);
        try {
          await tab.waitForURL(storeUrl, { waitUntil: "load" });
          assert.equal(await tab.title(), "Fixture Store");
        } finally {
          await tab.close();
        }
      } finally {
        await page.context().unroute(store);
      }
      assert.deepEqual(counts, { uploads: 3, inserts: 4, published: 1, pending: 1, moderate: 1 });
    }
  } finally {
    receiptCatalog = "ready";
    releaseReceiptCatalog();
    releaseInitialReceiptRead();
    releaseHeldRead();
    releaseUpload();
    releaseFirstInsert();
    releaseReview();
    releaseReviewQueue();
    for (const [match, handler] of routes) await page.unroute(match, handler);
  }
}

export async function exerciseCatalogReview({ page, origin }) {
  const catalogId = "00000000-0000-4000-8000-000000000061";
  const brandId = "00000000-0000-4000-8000-000000000062";
  const catalogName = "Vintage Canvas Weekend Tote";
  const draftName = "Canvas Weekend Tote Limited";
  const routes = [];
  const writes = [];
  let returnMatch = true;
  let lookupReads = 0;
  const addRoute = async (match, action) => {
    const predicate = (url) => url.origin === origin && match(url.pathname);
    routes.push([predicate, action]);
    await page.route(predicate, action);
  };
  await addRoute((path) => path.startsWith("/rest/v1/catalog_"), (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith("catalog_brands") || pathname.endsWith("catalog_products")) lookupReads++;
    const rows = pathname.endsWith("catalog_brands") ? [{ id: brandId, name: brand }] :
      pathname.endsWith("catalog_products") ? [{ id: catalogId, brand_id: brandId, name: catalogName, status: "active" }] : [];
    return browserJson(route, 200, rows);
  });
  await addRoute((path) => path.startsWith(storageRoot + "/"), (route) => {
    writes.push("photo");
    return browserJson(route, 200, { Key: "product-images/fixture.png" });
  });
  await addRoute((path) => path === productRoot, (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const row = route.request().postDataJSON();
    writes.push(row.catalog_product_id);
    assert.equal(row.title, draftName);
    assert.equal(row.catalog_variant_id, null);
    return browserJson(route, 201, { id: listingId, catalog_product_id: returnMatch ? row.catalog_product_id : null, catalog_variant_id: null });
  });
  await addRoute((path) => path === "/rest/v1/product_moderation" || path === "/functions/v1/moderate-product-image",
    (route) => route.request().method() === "POST" ? browserJson(route, 200, { ok: true }) : route.fallback());
  const titleInput = page.getByRole("textbox", { name: "Post title", exact: true });
  const brandInput = page.getByRole("textbox", { name: "Brand", exact: true });
  const dialog = page.getByRole("heading", { name: "Possible catalog match", exact: true });
  const publish = page.getByRole("button", { name: "Publish to Feed", exact: true });
  const matchChoice = page.getByRole("checkbox", { name: "Look for a catalog match", exact: true });
  const fillDraft = async (identify = true) => {
    await titleInput.fill(draftName);
    const more = page.getByRole("button", { name: "More details (optional)", exact: true });
    if (await more.getAttribute("aria-expanded") !== "true") await more.press("Enter");
    await brandInput.fill(brand);
    assert.equal(await matchChoice.getAttribute("aria-checked"), "false", "a fresh draft never auto-enables matching");
    if (identify) await matchChoice.press("Enter");
    assert.equal(await matchChoice.getAttribute("aria-checked"), String(identify));
    await page.getByRole("button", { name: "Category: Fashion", exact: true }).click();
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"), page.getByRole("button", { name: "Photo Library", exact: true }).click(),
    ]);
    await chooser.setFiles({ name: "listing.png", mimeType: "image/png", buffer: png });
    await page.getByText("Photo Ready", { exact: true }).waitFor();
  };
  try {
    await page.goto(origin + "/upload");
    assert.equal(await matchChoice.count(), 0, "optional matching is not displayed on the main photo form");
    await fillDraft(false);
    await publish.press("Enter");
    await page.getByText("Post saved.", { exact: true }).waitFor();
    assert.equal(await dialog.count(), 0, "a close catalog match never interrupts an ordinary photo post");
    assert.equal(lookupReads, 0, "posting normally does not attempt a catalog lookup");
    assert.deepEqual(writes.splice(0), ["photo", null]);
    await fillDraft();
    await publish.press("Enter");
    await dialog.waitFor();
    assert.ok(lookupReads > 0, "explicit permission runs the existing catalog lookup");
    await page.getByText(catalogName, { exact: true }).waitFor();
    assert.equal(await dialog.evaluate((node) => node === document.activeElement), true);
    assert.deepEqual(writes, []);
    await page.getByRole("button", { name: "Back to draft", exact: true }).press("Enter");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await publish.evaluate((node) => node === document.activeElement), true);
    assert.equal(await titleInput.inputValue(), draftName);
    assert.equal(await matchChoice.getAttribute("aria-checked"), "true", "the explicit choice remains with the same draft");
    await page.getByText("Photo Ready", { exact: true }).waitFor();
    assert.deepEqual(writes, []);
    await publish.press("Enter");
    await dialog.waitFor();
    await page.getByRole("tab", { name: /Search$/ }).click();
    await page.waitForURL(origin + "/search");
    await page.getByRole("tab", { name: /Upload$/ }).click();
    await page.waitForURL(origin + "/upload");
    await dialog.waitFor({ state: "hidden" });
    await page.getByText("Photo Ready", { exact: true }).waitFor();
    assert.equal(await titleInput.inputValue(), draftName);
    assert.deepEqual(writes, [], "leaving review must not upload or publish anything");
    await publish.press("Enter");
    await dialog.waitFor();
    await page.getByRole("button", { name: "Publish with this match", exact: true }).evaluate((button) => {
      button.click();
      button.click();
    });
    await page.getByText("Post saved with the catalog match.", { exact: true }).waitFor();
    assert.deepEqual(writes, ["photo", catalogId]);
    await fillDraft();
    await publish.press("Enter");
    await dialog.waitFor();
    await page.getByRole("button", { name: "Publish without a match", exact: true }).press("Enter");
    await page.getByText("Post saved.", { exact: true }).waitFor();
    assert.deepEqual(writes, ["photo", catalogId, "photo", null]);
    // The server can save the listing but decline the requested binding.
    returnMatch = false;
    await fillDraft();
    await publish.press("Enter");
    await dialog.waitFor();
    await page.getByRole("button", { name: "Publish with this match", exact: true }).press("Enter");
    await page.getByText("Post saved without the catalog match.", { exact: true }).waitFor();
    assert.equal(await page.getByText("Post saved with the catalog match.", { exact: true }).count(), 0);
    assert.deepEqual(writes, ["photo", catalogId, "photo", null, "photo", catalogId]);
  } finally {
    for (const [match, action] of routes) await page.unroute(match, action);
  }
}
