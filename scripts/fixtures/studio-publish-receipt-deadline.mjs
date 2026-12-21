import assert from "node:assert/strict";
import { replacementJpeg } from "./staging-photo-replacement-jpeg.mjs";
import { reportPublishReminderProblem } from "./invite-ledger-recovery.mjs";
import { commerceBuyerEmail, commerceBuyerId, commerceCreatorId, fixtureAvatarPng, productId, testerEmail, testerPassword } from "./iphone-beta-backend.mjs";

export const studioKeyboardReceiptFixtureId = "00000000-0000-4000-8000-000000001041";

export async function exerciseStudioPublishReceiptDeadline(page, origin, { fullLoop = false, touch = false, readTrouble = false, startAnother = false, focusRecovery = false, backupVariant = null, returningViewer = false, restartReview = false, freshReview = false, reminderLedger = false, touchReviewPrompt = false, restartDuringWrite = false, partialTag = false, taggedViewerAfterRestart = false } = {}) {
  if (touch) await page.setViewportSize({ width: 320, height: 540 });
  const activate = (control) => touch ? control.tap() : control.press("Enter");
  assert.ok(!returningViewer || (fullLoop && !startAnother));
  assert.ok(!reminderLedger || freshReview);
  assert.ok(!touchReviewPrompt || (touch && startAnother));
  assert.ok(!partialTag || restartDuringWrite);
  assert.ok(!taggedViewerAfterRestart || partialTag);
  const brandFixture = { id: "00000000-0000-4000-8000-000000001071", slug: "workbench-signal", name: "Workbench Signal" };
  const productFixture = {
    id: "00000000-0000-4000-8000-000000001072", brand_id: brandFixture.id,
    name: "Bench Monitor", model_number: "WS-7",
    catalog_subcategories: { catalog_categories: { slug: "electronics", name: "Electronics" } },
    catalog_product_families: null,
  };
  let unavailableNameRead = false;
  let validModelRead = false;
  if (partialTag) {
    await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/catalog_brands",
      (route) => route.fulfill({ status: 200, json: [brandFixture] }));
    await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/catalog_aliases",
      (route) => route.fulfill({ status: 200, json: [] }));
    await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/catalog_products", (route) => {
      const params = new URL(route.request().url()).searchParams;
      assert.equal(route.request().method(), "GET");
      if (params.get("select") === "id,name,model_number" && params.get("id") === "in.(" + productFixture.id + ")") {
        const { id, name, model_number } = productFixture;
        return route.fulfill({ status: 200, json: [{ id, name, model_number }] });
      }
      if (params.get("brand_id") !== "eq." + brandFixture.id) return route.fallback();
      if (params.has("name")) {
        unavailableNameRead = true;
        return route.fulfill({ status: 503, json: { message: "Synthetic name index unavailable" } });
      }
      const match = params.get("model_number")?.includes("WS-7");
      validModelRead ||= !!match;
      return route.fulfill({ status: 200, json: match ? [productFixture] : [] });
    });
  }
  const receiptListingId = focusRecovery || returningViewer || taggedViewerAfterRestart ? studioKeyboardReceiptFixtureId : productId;
  const optionalSource = "https://fixture-lamp-store.example.invalid/fixture-lamp?finish=warm&mount=bench";
  const title = "Synthetic workbench light";
  const revised = "Warm lamp above the vise";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const text = (name) => page.getByText(name, { exact: true }).filter({ visible: true });
  let release, releaseFirstRead;
  const heldRead = readTrouble ? new Promise((resolve) => { releaseFirstRead = resolve; }) : null;
  const held = new Promise((resolve) => { release = resolve; });
  let uploads = 0, insertAttempts = 0, editAttempts = 0, reads = 0, reviews = 0;
  let listing, objectPath;
  const storage = "/storage/v1/object/product-images/";
  await page.route((url) => url.origin === origin && url.pathname.startsWith(storage), (route) => {
    assert.equal(route.request().method(), "POST");
    assert.deepEqual(route.request().postDataBuffer(), fixtureAvatarPng);
    assert.equal(++uploads, 1);
    objectPath = new URL(route.request().url()).pathname.slice(storage.length);
    assert.ok(objectPath.startsWith(commerceCreatorId + "/"));
    return route.fulfill({ status: 200, json: { Key: "product-images/" + objectPath } });
  });
  if (fullLoop || touchReviewPrompt || partialTag) {
    await page.route((url) => url.origin === origin && url.pathname.startsWith("/storage/v1/object/public/product-images/"), (route) => {
      assert.equal(route.request().method(), "GET");
      assert.equal(route.request().url(), listing.image_url);
      return route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng });
    });
  }
  await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", async (route) => {
    const request = route.request(), query = new URL(request.url()).searchParams;
    if (request.method() === "POST") {
      assert.equal(++insertAttempts, 1);
      const submitted = request.postDataJSON();
      assert.equal(submitted.title, title);
      if (returningViewer || partialTag) assert.equal(submitted.url, optionalSource);
      if (partialTag) {
        assert.equal(submitted.catalog_product_id, productFixture.id);
        assert.equal(submitted.catalog_variant_id, null);
        assert.equal(submitted.category, "electronics");
      }
      assert.equal(submitted.user_id, commerceCreatorId);
      assert.equal(submitted.image_url, origin + "/storage/v1/object/public/product-images/" + objectPath);
      listing = { ...submitted, id: receiptListingId, created_at: "2026-01-01T00:00:00Z", product_moderation: null };
      if (!freshReview) await held;
      return route.fulfill({ status: 201, json: { id: receiptListingId, catalog_product_id: partialTag ? productFixture.id : null, catalog_variant_id: null } }).catch(() => {});
    }
    if (request.method() === "PATCH") {
      assert.equal(fullLoop, true);
      assert.equal(++editAttempts, 1);
      assert.equal(query.get("id"), "eq." + receiptListingId);
      assert.equal(query.get("user_id"), "eq." + commerceCreatorId);
      assert.equal(query.get("title"), "eq." + title);
      assert.deepEqual(request.postDataJSON(), { title: revised });
      listing = { ...listing, title: revised };
      return route.fulfill({ status: 503, json: { message: "Synthetic edit reply lost after commit" } });
    }
    if (query.get("select") === "id,user_id,image_url") {
      assert.equal(query.get("user_id"), "eq." + commerceCreatorId);
      assert.equal(query.get("image_url"), "eq." + listing.image_url);
      reads++;
      if (readTrouble && reads === 1) {
        await heldRead;
        return route.fulfill({ status: 400, json: { message: "Synthetic previous post check failed" } });
      }
      if (readTrouble && reads === 2) return route.fulfill({ status: 200, json: [] });
      assert.equal(reads, readTrouble ? 3 : 1);
      return route.fulfill({ status: 200, json: [{ id: listing.id, user_id: listing.user_id, image_url: listing.image_url }] });
    }
    if (listing) return route.fulfill({ status: 200, json: [listing] });
    return route.fallback();
  });
  await page.route((url) => url.origin === origin && (
    url.pathname === "/rest/v1/product_moderation" || url.pathname === "/functions/v1/moderate-product-image"
  ), (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "POST") return route.fallback();
    reviews++;
    if (!freshReview) return route.fallback();
    assert.equal(insertAttempts, 1);
    if (path === "/rest/v1/product_moderation") {
      assert.deepEqual(request.postDataJSON(),
        { product_id: receiptListingId, status: "pending", is_blurred: false, is_hidden: false });
      return route.fulfill({ status: 201 });
    }
    assert.deepEqual(request.postDataJSON(), { productId: receiptListingId, imageUrl: listing.image_url });
    return route.fulfill({ status: 200, json: { ok: true } });
  });
  try {
    await page.goto(origin + "/upload");
    if (touch) await page.evaluate(() => {
      window.fixtureReceiptTouches = 0;
      document.addEventListener("pointerdown", (event) => {
        if (event.pointerType === "touch") window.fixtureReceiptTouches++;
      });
    });
    const draft = page.getByRole("textbox", { name: "Caption", exact: true });
    const reviewSlot = "penchant.publish-review.v1." + commerceCreatorId;
    const faultFlag = "fixture-studio-review-storage-fault";
    const availablePublish = button("Publish to Feed").and(page.locator(':not([aria-disabled="true"])'));
    if (freshReview) {
      const ownPosts = button("Check my posts");
      const warning = text("Couldn’t check or save the publish reminder on this device. If you tried recently, check your posts before trying again.");
      const restored = text("An earlier publish on this device was not confirmed. Check your posts before trying again.");
      await availablePublish.waitFor();
      await page.evaluate((key) => sessionStorage.setItem(key, String(Date.now() - 25 * 60 * 60 * 1000)), reviewSlot);
      await page.reload();
      await availablePublish.waitFor();
      assert.equal(await restored.count(), 0, "an expired reminder never locks a new post");
      assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), reviewSlot), null);
      await page.addInitScript(({ slot, flag }) => {
        const original = Storage.prototype.getItem;
        Storage.prototype.getItem = function(key) {
          if (this === window.sessionStorage && key === slot && original.call(this, flag) === "read") {
            throw new Error("Synthetic owner reminder read unavailable");
          }
          return original.call(this, key);
        };
      }, { slot: reviewSlot, flag: faultFlag });
      await page.evaluate((flag) => sessionStorage.setItem(flag, "read"), faultFlag);
      await page.reload();
      await warning.waitFor();
      await availablePublish.waitFor();
      assert.equal(await restored.count(), 0, "a storage read failure is not a confirmed past attempt");
      assert.equal(await button("Allow another publish attempt").count(), 0);
      if (reminderLedger) {
        const unshared = "Private synthetic caption, not a feedback message.";
        await draft.fill(unshared);
        const [chooser] = await Promise.all([page.waitForEvent("filechooser"), activate(button("Photo Library"))]);
        await chooser.setFiles({ name: "private-test-draft.png", mimeType: "image/png", buffer: fixtureAvatarPng });
        await text("Photo Ready").waitFor();
        await reportPublishReminderProblem(page, { origin, viewerId: commerceCreatorId });
        assert.equal(await draft.inputValue(), unshared);
        await text("Photo Ready").waitFor();
        await warning.waitFor();
        assert.deepEqual({ uploads, insertAttempts, reads, reviews }, { uploads: 0, insertAttempts: 0, reads: 0, reviews: 0 });
      }
      await ownPosts.press("Enter");
      await page.waitForURL(origin + "/seller/" + commerceCreatorId);
      assert.deepEqual({ uploads, insertAttempts, reads, reviews }, { uploads: 0, insertAttempts: 0, reads: 0, reviews: 0 });
      await page.evaluate((flag) => sessionStorage.removeItem(flag), faultFlag);
      await page.goto(origin + "/upload");
      await availablePublish.waitFor();
      assert.equal(await warning.count(), 0);
      assert.equal(await ownPosts.count(), 0);
    }
    const differentBackup = "A separate caption I saved on this device";
    if (backupVariant) {
      await draft.fill(backupVariant === "different" ? differentBackup : title);
      await activate(button("Save caption on this phone"));
      await text("Caption saved on this phone.").waitFor();
    }
    await draft.fill(title);
    if (returningViewer || partialTag) await page.getByRole("textbox", { name: "Where to find it (optional link)", exact: true }).fill(optionalSource);
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), activate(button("Photo Library"))]);
    await picker.setFiles({ name: "synthetic-workbench.png", mimeType: "image/png", buffer: fixtureAvatarPng });
    await text("Photo Ready").waitFor();
    if (freshReview) {
      await activate(availablePublish);
      await text("Post saved.").waitFor();
      await text("Photo visibility can change after review.").waitFor();
      await page.waitForFunction((key) => sessionStorage.getItem(key) === null, reviewSlot);
      await page.reload();
      await availablePublish.waitFor();
      assert.equal(await button("Check my posts").count(), 0);
      assert.equal(await button("Allow another publish attempt").count(), 0);
      assert.deepEqual({ uploads, insertAttempts, reads, reviews }, { uploads: 1, insertAttempts: 1, reads: 0, reviews: 2 });
      return;
    }
    if (partialTag) {
      const brand = page.getByRole("textbox", { name: "Brand", exact: true });
      await brand.fill(brandFixture.name);
      await activate(button("Brand suggestion: " + brandFixture.name));
      const search = page.getByRole("textbox", { name: "Search products for selected brand", exact: true });
      await search.fill("WS-7");
      await text("Some product results couldn’t be checked. Retry").waitFor();
      await activate(button("Product suggestion: Bench Monitor, WS-7"));
      await text("Electronics · Filled from the product").waitFor();
      assert.equal(await draft.inputValue(), title);
      assert.equal(await page.getByRole("textbox", { name: "Where to find it (optional link)", exact: true }).inputValue(), optionalSource);
      assert.equal(unavailableNameRead && validModelRead, true);
      assert.deepEqual({ uploads, insertAttempts }, { uploads: 0, insertAttempts: 0 });
    }
    await page.clock.install();
    const started = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname === "/rest/v1/products");
    await activate(button("Publish to Feed"));
    await started;
    await text("Photo uploaded. Saving your post…").waitFor();
    if (restartDuringWrite) {
      await page.waitForFunction((key) => /^\d+:\d+$/.test(sessionStorage.getItem(key) ?? ""), reviewSlot);
      assert.equal(await text("Couldn’t confirm whether your post was published. Check your profile before posting again.").count(), 0);
      assert.equal(await text("Post saved.").count(), 0);
      await page.reload();
      await text("An earlier publish on this device was not confirmed. Check your posts before trying again.").waitFor();
      await button("Check my posts").waitFor();
      assert.equal(await button("Find this post").count(), 0, "no photo locator was held on this device");
      assert.equal(await draft.inputValue(), "");
      assert.equal(await text("Photo Ready").count(), 0);
      assert.equal(await button("Publish to Feed").isDisabled(), true);
      if (partialTag) {
        await activate(button("Check my posts"));
        await page.waitForURL(origin + "/seller/" + commerceCreatorId);
        await text(title).first().waitFor();
        assert.equal(listing.catalog_product_id, productFixture.id);
        assert.equal(listing.url, optionalSource);
      }
      release();
      if (taggedViewerAfterRestart) {
        await page.goto(origin + "/profile");
        await button("Sign Out").press("Enter");
        await text("You’re not signed in.").waitFor();
        await button("Sign In").press("Enter");
        await page.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await button("Sign in").press("Enter");
        await page.waitForURL(origin + "/profile");
        await page.goto(origin + "/search");
        const search = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
        assert.ok(!title.includes("WS-7"), "the buyer discovers from the catalog tag, not a copied model in the caption");
        await search.fill("WS-7");
        await button("Filter results to photos").press("Enter");
        await button("Open " + title).press("Enter");
        await page.waitForURL(origin + "/" + receiptListingId);
        await page.getByRole("heading", { name: title, exact: true }).waitFor();
        await page.locator(`img[src="${listing.image_url}"]`).filter({ visible: true }).first().evaluate((image) => image.decode());
        assert.equal(await button("Edit Post").count(), 0);
        for (const status of [503, 201]) {
          const receipt = page.waitForResponse((response) =>
            response.request().method() === "POST" &&
            new URL(response.url()).pathname === "/rest/v1/product_saves");
          await button("Save product").and(page.locator(':not([aria-disabled="true"])')).press("Enter");
          assert.equal((await receipt).status(), status);
        }
        await button("Remove saved product").waitFor();
        await page.reload();
        await button("Remove saved product").waitFor();
        await page.getByRole("heading", { name: title, exact: true }).waitFor();
        await page.evaluate(() => {
          window.fixtureSourceAttempts = [];
          window.open = (url) => { window.fixtureSourceAttempts.push(String(url)); return null; };
        });
        const attempt = page.waitForResponse((response) =>
          response.request().method() === "POST" &&
          new URL(response.url()).pathname === "/rest/v1/user_events" &&
          response.request().postDataJSON().event_type === "shop_click");
        await button("Open Link").press("Enter");
        await attempt;
        assert.deepEqual(await page.evaluate(() => window.fixtureSourceAttempts), [optionalSource]);
      }
      assert.deepEqual({ uploads, insertAttempts, reads, reviews }, { uploads: 1, insertAttempts: 1, reads: 0, reviews: 0 });
      return;
    }
    await page.clock.runFor(8_250);
    await text("Couldn’t confirm whether your post was published. Check your profile before posting again.").waitFor();
    assert.equal(await draft.inputValue(), title);
    assert.equal(await button("Publish to Feed").isDisabled(), true);
    assert.equal(await text("Post saved.").count(), 0);
    const find = button("Find this post");
    if (restartReview) {
      const key = "penchant.publish-review.v1." + commerceCreatorId;
      const restored = text("An earlier publish on this device was not confirmed. Check your posts before trying again.");
      const priorPosts = button("Check my posts");
      const publish = button("Publish to Feed");
      const signIn = async (email) => {
        await button("Sign In").press("Enter");
        await page.getByPlaceholder("Email", { exact: true }).fill(email);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await button("Sign in").press("Enter");
        await page.waitForURL(origin + "/profile");
      };
      const signOut = async () => {
        await page.goto(origin + "/profile");
        await button("Sign Out").press("Enter");
        await text("You’re not signed in.").waitFor();
      };
      await page.waitForFunction((slot) => /^\d+(?::\d+)?$/.test(window.sessionStorage.getItem(slot) ?? ""), key);
      assert.equal(await page.evaluate(() =>
        Object.keys(window.sessionStorage).filter(k => k.startsWith("penchant.publish-review.v1.")).length), 1);
      release();
      await page.reload();
      await restored.waitFor();
      assert.equal(await draft.inputValue(), "", "the reminder does not restore private text");
      assert.equal(await text("Photo Ready").count(), 0);
      assert.equal(await publish.isDisabled(), true);
      assert.equal(await find.count(), 0, "the reminder contains no storage locator");
      await priorPosts.waitFor();
      await signOut();
      await signIn(commerceBuyerEmail);
      await page.goto(origin + "/upload");
      await publish.and(page.locator(':not([aria-disabled="true"])')).waitFor();
      assert.equal(await restored.count(), 0);
      assert.equal(await priorPosts.count(), 0);
      assert.equal(await draft.inputValue(), "");
      await signOut();
      await signIn(testerEmail);
      await page.goto(origin + "/upload");
      await restored.waitFor();
      assert.equal(await publish.isDisabled(), true);
      await button("Allow another publish attempt").press("Enter");
      await button("Keep publishing locked").and(page.locator(":focus")).waitFor();
      await button("Keep publishing locked").press("Enter");
      await button("Allow another publish attempt").and(page.locator(":focus")).waitFor();
      assert.equal(await publish.isDisabled(), true);
      await button("Allow another publish attempt").press("Enter");
      await button("Unlock Publish").press("Enter");
      await publish.and(page.locator(':not([aria-disabled="true"])')).waitFor();
      await page.waitForFunction((slot) => window.sessionStorage.getItem(slot) === null, key);
      await page.reload();
      await publish.and(page.locator(':not([aria-disabled="true"])')).waitFor();
      assert.equal(await restored.count(), 0);
      assert.deepEqual({ uploads, insertAttempts, reads, reviews }, { uploads: 1, insertAttempts: 1, reads: 0, reviews: 0 });
      return;
    }
    if (returningViewer) {
      const askRetry = button("Allow another publish attempt");
      const keepLocked = button("Keep publishing locked");
      await activate(askRetry);
      await page.getByRole("heading", { name: "Allow publishing again?", exact: true }).waitFor();
      await keepLocked.and(page.locator(":focus")).waitFor();
      assert.equal(await button("Publish to Feed").isDisabled(), true);
      await activate(keepLocked);
      await askRetry.and(page.locator(":focus")).waitFor();
      assert.equal(await button("Publish to Feed").isDisabled(), true);
      assert.equal(await draft.inputValue(), title);
      assert.deepEqual({ uploads, insertAttempts, reads }, { uploads: 1, insertAttempts: 1, reads: 0 });
    }
    if (touch) {
      await page.setViewportSize({ width: 320, height: 360 });
      await find.scrollIntoViewIfNeeded();
      const bounds = await find.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 321);
    }
    if (touchReviewPrompt) {
      const askRetry = button("Allow another publish attempt");
      const keepLocked = button("Keep publishing locked");
      const unlockPublish = button("Unlock Publish");
      const checkPosts = button("Check my posts");
      const prompt = page.getByRole("heading", { name: "Allow publishing again?", exact: true });
      const publish = button("Publish to Feed");
      await activate(askRetry);
      await prompt.waitFor();
      for (const control of [keepLocked, unlockPublish]) {
        await control.scrollIntoViewIfNeeded();
        const box = await control.boundingBox();
        assert.ok(box && box.width >= 44 && box.height >= 44);
        assert.ok(box.x >= 0 && box.x + box.width <= 321, "the confirmation fits a 320px Studio");
      }
      await activate(checkPosts);
      await page.waitForURL(origin + "/seller/" + commerceCreatorId);
      await activate(button("Back from creator"));
      await page.waitForURL(origin + "/upload");
      await askRetry.waitFor();
      assert.equal(await prompt.count(), 0, "leaving Studio dismisses the choice, not the publish lock");
      assert.equal(await publish.isDisabled(), true);
      await activate(askRetry);
      await activate(keepLocked);
      await askRetry.waitFor();
      assert.equal(await publish.isDisabled(), true);
      assert.equal(await draft.inputValue(), title);
      await text("Photo Ready").waitFor();
      assert.deepEqual({ uploads, insertAttempts, reads, reviews }, { uploads: 1, insertAttempts: 1, reads: 0, reviews: 0 });
    }
    await activate(find);
    if (readTrouble) {
      await find.and(page.locator('[aria-disabled="true"]')).waitFor();
      const profileCheck = button("Check my posts");
      if (focusRecovery) await profileCheck.focus();
      releaseFirstRead();
      await text("Couldn’t check this post. Your draft is still here.").waitFor();
      if (focusRecovery) await profileCheck.and(page.locator(":focus")).waitFor();
      assert.equal(await text("Still unconfirmed. Not finding it does not mean it wasn’t published.").count(), 0);
      assert.equal(await draft.inputValue(), title);
      assert.equal(await button("Publish to Feed").isDisabled(), true);
      assert.deepEqual({ uploads, insertAttempts, reads }, { uploads: 1, insertAttempts: 1, reads: 1 });
      await activate(find);
      await text("Still unconfirmed. Not finding it does not mean it wasn’t published.").waitFor();
      if (focusRecovery) await find.and(page.locator(":focus")).waitFor();
      assert.equal(await text("Couldn’t check this post. Your draft is still here.").count(), 0);
      assert.equal(await button("Publish to Feed").isDisabled(), true);
      assert.deepEqual({ uploads, insertAttempts, reads }, { uploads: 1, insertAttempts: 1, reads: 2 });
      await activate(find);
    }
    await text("Found your earlier post. Nothing was posted again.").waitFor();
    if (focusRecovery) await button("View earlier post").and(page.locator(":focus")).waitFor();
    release();
    assert.equal(await button("Publish to Feed").isDisabled(), true);
    assert.equal(await draft.inputValue(), title);
    assert.equal(uploads, 1);
    assert.equal(insertAttempts, 1);
    assert.equal(reads, readTrouble ? 3 : 1);
    assert.equal(reviews, 0);
    if (touch) assert.ok(await page.evaluate(() => window.fixtureReceiptTouches) >= (touchReviewPrompt ? 8 : readTrouble ? 5 : 3),
      "the pending receipt path used touches, not just keyboard activation");
    if (startAnother) {
      await activate(button("Start another post"));
      await text("Start a new photo draft?").waitFor();
      await text("This clears the draft on this device. Your earlier post stays as it is.").waitFor();
      assert.equal(await draft.inputValue(), title);
      await activate(button("Keep this draft"));
      assert.equal(await draft.inputValue(), title);
      if (backupVariant) {
        assert.equal(await button("Remove saved caption").isVisible(), true);
      }
      await activate(button("Start another post"));
      // Only the fixture's independent moderation system approves the post.
      listing = { ...listing, product_moderation: { status: "approved", is_hidden: false, is_blurred: false } };
      const refreshed = focusRecovery ? page.waitForRequest((request) => {
        const url = new URL(request.url());
        return request.method() === "GET" && url.pathname === "/rest/v1/products" &&
          !url.searchParams.has("id") && !url.searchParams.has("user_id");
      }) : null;
      await activate(button("Start new draft"));
      if (refreshed) await refreshed;
      await button("Photo Library").waitFor();
      assert.equal(await draft.inputValue(), "");
      assert.equal(await text("Photo Ready").count(), 0);
      assert.equal(await button("View earlier post").count(), 0);
      assert.deepEqual({ uploads, insertAttempts, editAttempts, reviews }, { uploads: 1, insertAttempts: 1, editAttempts: 0, reviews: 0 });
      if (backupVariant === "matching") {
        await page.waitForFunction((owner) =>
          window.sessionStorage.getItem("penchant.caption-draft.v1." + owner) === null, commerceCreatorId);
        assert.equal(await button("Restore saved caption").count(), 0);
      }
      if (backupVariant === "different") {
        await activate(button("Restore saved caption"));
        assert.equal(await draft.inputValue(), differentBackup);
        assert.equal(await text("Photo Ready").count(), 0);
      }
    }
    if (fullLoop) {
      // Simulate the separate moderation approval in the disposable fixture
      // only. Neither verifying a receipt nor editing the caption approves it.
      listing = { ...listing, product_moderation: { status: "approved", is_hidden: false, is_blurred: false } };
      const sourcePhoto = listing.image_url;
      if (focusRecovery && startAnother) {
        await page.getByRole("tab", { name: /Profile$/ }).press("Enter");
        await page.waitForURL(origin + "/profile");
        await button("Public Profile").press("Enter");
        await page.waitForURL(origin + "/seller/" + commerceCreatorId);
        await button("Open " + title).press("Enter");
      } else if (startAnother) await page.goto(origin + "/" + receiptListingId);
      else await button("View earlier post").press("Enter");
      await page.waitForURL(origin + "/" + receiptListingId);
      await page.getByRole("heading", { name: title, exact: true }).waitFor();
      await button("Edit Post").press("Enter");
      await page.waitForURL(origin + "/edit/" + receiptListingId);
      await page.getByPlaceholder("Caption", { exact: true }).fill(revised);
      await button("Save changes").press("Enter");
      await text("The latest post matches your edits. No need to submit again.").waitFor();
      assert.equal(await button("Save changes").isDisabled(), true);
      await button("Done reviewing").press("Enter");
      await page.waitForURL(origin + "/" + receiptListingId);
      await page.getByRole("heading", { name: revised, exact: true }).waitFor();

      await page.goto(origin + "/profile");
      await button("Sign Out").press("Enter");
      await text("You’re not signed in.").waitFor();
      if (returningViewer) {
        await button("Sign In").press("Enter");
        await page.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await button("Sign in").press("Enter");
        await page.waitForURL(origin + "/profile");
      }
      await page.goto(origin + "/search");
      const query = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
      await query.fill("warm lamp");
      await button("Filter results to photos").press("Enter");
      await button("Open " + revised).press("Enter");
      await page.waitForURL(origin + "/" + receiptListingId);
      await page.getByRole("heading", { name: revised, exact: true }).waitFor();
      await page.locator(`img[src="${sourcePhoto}"]`).filter({ visible: true }).first().evaluate((image) => image.decode());
      assert.equal(await button("Edit Post").count(), 0);
      if (returningViewer) {
        const save = button("Save product");
        const saved = button("Remove saved product");
        for (const status of [503, 201]) {
          const receipt = page.waitForResponse((response) =>
            response.request().method() === "POST" &&
            new URL(response.url()).pathname === "/rest/v1/product_saves");
          await save.and(page.locator(':not([aria-disabled="true"])')).press("Enter");
          assert.equal((await receipt).status(), status);
        }
        await saved.waitFor();
        await page.reload();
        await saved.waitFor();
        await page.getByRole("heading", { name: revised, exact: true }).waitFor();
        assert.equal(await button("Show tagged product").count(), 0);
        await page.evaluate(() => {
          window.fixtureSourceAttempts = [];
          window.open = (url) => { window.fixtureSourceAttempts.push(String(url)); return null; };
        });
        const attempt = page.waitForResponse((response) =>
          response.request().method() === "POST" &&
          new URL(response.url()).pathname === "/rest/v1/user_events" &&
          JSON.stringify(response.request().postDataJSON()).includes('"shop_click"'));
        await button("Open Link").press("Enter");
        await attempt;
        assert.deepEqual(await page.evaluate(() => window.fixtureSourceAttempts), [optionalSource]);
        assert.equal(listing.url, optionalSource);
      } else assert.equal(await button("Open Link").count(), 0);
      assert.deepEqual({ uploads, insertAttempts, editAttempts }, { uploads: 1, insertAttempts: 1, editAttempts: 1 });
      assert.equal(listing.image_url, sourcePhoto);
    }
  } finally {
    releaseFirstRead?.();
    release();
  }
}

export async function exerciseStudioPhotoStorageDeadline(page, origin, { switchOwner = null, rejectOldStorage = false } = {}) {
  const title = "Synthetic lamp storage test";
  const newTitle = "Different author and a new photo";
  const button = (name) => page.getByRole("button", { name, exact: true });
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const paths = [];
  let posts = 0;
  const storage = "/storage/v1/object/product-images/";
  await page.route((url) => url.origin === origin && url.pathname.startsWith(storage), async (route) => {
    assert.equal(route.request().method(), "POST");
    const newAccount = Boolean(switchOwner && paths.length === 1);
    assert.deepEqual(route.request().postDataBuffer(), newAccount ? replacementJpeg : fixtureAvatarPng);
    assert.equal(route.request().headers()["x-upsert"], "false");
    const file = new URL(route.request().url()).pathname.slice(storage.length);
    assert.ok(file.startsWith((newAccount ? commerceBuyerId : commerceCreatorId) + "/"));
    paths.push(file);
    if (paths.length === 1) {
      await held;
      if (rejectOldStorage) return route.fulfill({ status: 400, json: { message: "Synthetic delayed Storage refusal" } });
    }
    if (paths.length === 2) assert.notEqual(paths[0], paths[1], "explicit retry must not overwrite an earlier upload");
    return route.fulfill({ status: 200, json: { Key: "product-images/" + file } }).catch(() => {});
  });
  await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    assert.equal(++posts, 1);
    const body = route.request().postDataJSON();
    assert.equal(body.title, switchOwner ? newTitle : title);
    assert.equal(body.user_id, switchOwner ? commerceBuyerId : commerceCreatorId);
    assert.equal(body.image_url, origin + "/storage/v1/object/public/product-images/" + paths[1]);
    return route.fulfill({ status: 201, json: { id: productId, catalog_product_id: null, catalog_variant_id: null } });
  });
  await page.route((url) => url.origin === origin &&
    ["/functions/v1/moderate-product-image", "/rest/v1/product_moderation"].includes(url.pathname),
  (route) => route.fulfill({ status: 201, json: { status: "approved" } }));
  try {
    await page.goto(origin + "/upload");
    const draft = page.getByRole("textbox", { name: "Caption", exact: true });
    await draft.fill(title);
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), button("Photo Library").press("Enter")]);
    await picker.setFiles({ name: "fixture-storage.png", mimeType: "image/png", buffer: fixtureAvatarPng });
    const ready = page.getByText("Photo Ready", { exact: true });
    await ready.waitFor();
    if (!switchOwner) await page.clock.install();
    const started = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname.startsWith(storage));
    await button("Publish to Feed").press("Enter");
    await started;
    if (switchOwner) {
      await switchOwner();
      await draft.waitFor();
      assert.equal(await draft.inputValue(), "", "the new account starts with an empty caption");
      assert.equal(await ready.count(), 0, "the old photo must not appear in the new draft");
      await draft.fill(newTitle);
      const oldReceipt = page.waitForResponse((response) => new URL(response.url()).pathname === storage + paths[0]);
      release();
      await oldReceipt;
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(posts, 0, "a receipt for the old author cannot insert a post after changing accounts");
      assert.equal(paths.length, 1, "changing accounts cannot automatically retry the old upload");
      assert.equal(await draft.inputValue(), newTitle);
      assert.equal(await page.getByText("Post saved.", { exact: true }).count(), 0);
      assert.equal(await page.getByText(/Photo storage rejected|Your sign-in changed|Couldn’t confirm the photo upload/).count(), 0);
      const [newPicker] = await Promise.all([page.waitForEvent("filechooser"), button("Photo Library").press("Enter")]);
      await newPicker.setFiles({ name: "fixture-new-account.jpg", mimeType: "image/jpeg", buffer: replacementJpeg });
      await ready.waitFor();
      await button("Publish to Feed").press("Enter");
      await page.getByText("Post saved.", { exact: true }).waitFor();
      assert.equal(posts, 1);
      assert.equal(paths.length, 2);
      return;
    }
    await page.clock.runFor(25_300);
    await page.getByText("Couldn’t confirm the photo upload. No post was attempted. Your draft is still here.", { exact: true }).waitFor();
    await ready.waitFor();
    assert.equal(await draft.inputValue(), title);
    assert.equal(await button("Find this post").count(), 0);
    assert.equal(posts, 0);
    assert.equal(paths.length, 1);
    release();
    await page.clock.runFor(800);
    assert.equal(posts, 0, "late Storage success may not start a post");
    assert.equal(paths.length, 1, "there is no automatic upload retry");
    await button("Publish to Feed").press("Enter");
    await page.getByText("Post saved.", { exact: true }).waitFor();
    assert.equal(posts, 1);
    assert.equal(paths.length, 2);
  } finally {
    release();
  }
}

export async function exerciseStudioLocalPhotoReadDeadline(page, origin) {
  // Hold only the synthetic picked-file bytes. All non-local-picture
  // fetches (including the loopback API) keep their normal fixture behavior.
  await page.addInitScript(() => {
    const nativeFetch = window.fetch.bind(window);
    window.fetch = (input, options) => {
      const uri = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (window.fixtureHoldLocalPhoto && /^(blob:|data:image\b)/.test(uri)) {
        window.fixturePhotoReadStarted = true;
        return new Promise((resolve, reject) => {
          window.fixtureReleaseLocalPhoto = () => nativeFetch(input, options).then(resolve, reject);
        });
      }
      return nativeFetch(input, options);
    };
  });
  await page.goto(origin + "/upload");
  const title = "Synthetic lamp local photo test";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const draft = page.getByRole("textbox", { name: "Caption", exact: true });
  const ready = page.getByText("Photo Ready", { exact: true });
  let uploads = 0, posts = 0;
  await page.route((url) => url.origin === origin && url.pathname.startsWith("/storage/v1/object/product-images/"), (route) => {
    const path = new URL(route.request().url()).pathname;
    assert.equal(route.request().method(), "POST");
    assert.deepEqual(route.request().postDataBuffer(), fixtureAvatarPng);
    uploads++;
    return route.fulfill({ status: 200, json: { Key: "product-images/" + path.slice("/storage/v1/object/product-images/".length) } });
  });
  await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    assert.equal(route.request().postDataJSON().title, title);
    posts++;
    return route.fulfill({ status: 201, json: { id: productId, catalog_product_id: null, catalog_variant_id: null } });
  });
  await page.route((url) => url.origin === origin &&
    ["/functions/v1/moderate-product-image", "/rest/v1/product_moderation"].includes(url.pathname),
  (route) => route.fulfill({ status: 201, json: { status: "approved" } }));
  await draft.fill(title);
  const [picker] = await Promise.all([page.waitForEvent("filechooser"), button("Photo Library").press("Enter")]);
  await picker.setFiles({ name: "fixture-local-read.png", mimeType: "image/png", buffer: fixtureAvatarPng });
  await ready.waitFor();
  await page.clock.install();
  await page.evaluate(() => { window.fixtureHoldLocalPhoto = true; });
  try {
    await button("Publish to Feed").press("Enter");
    await page.waitForFunction(() => window.fixturePhotoReadStarted === true);
    await page.clock.runFor(12_250);
    await page.getByText("Couldn’t read the selected photo on this device. Your draft is still here. Choose the photo again or try a JPEG copy.", { exact: true }).waitFor();
    assert.equal(await draft.inputValue(), title);
    await ready.waitFor();
    assert.equal(uploads + posts, 0);
    await page.evaluate(() => {
      window.fixtureHoldLocalPhoto = false;
      window.fixtureReleaseLocalPhoto();
    });
    await page.clock.runFor(500);
    assert.equal(uploads + posts, 0, "late photo bytes cannot start Storage or a post");
    await button("Publish to Feed").press("Enter");
    await page.getByText("Post saved.", { exact: true }).waitFor();
    assert.deepEqual({ uploads, posts }, { uploads: 1, posts: 1 });
  } finally {
    await page.evaluate(() => { window.fixtureReleaseLocalPhoto?.(); });
  }
}


export async function exerciseStudioPhotoReplacementAfterFailure(page, origin) {
  const title = "Synthetic lamp replacement photo";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const text = (name) => page.getByText(name, { exact: true }).filter({ visible: true });
  const storage = "/storage/v1/object/product-images/";
  const uploads = [];
  let posts = 0;
  await page.route((url) => url.origin === origin && url.pathname.startsWith(storage), (route) => {
    const request = route.request();
    assert.equal(request.method(), "POST");
    const path = new URL(request.url()).pathname.slice(storage.length);
    assert.ok(path.startsWith(commerceCreatorId + "/"));
    assert.equal(request.headers()["x-upsert"], "false");
    uploads.push(path);
    if (uploads.length === 1) {
      assert.deepEqual(request.postDataBuffer(), fixtureAvatarPng);
      return route.fulfill({ status: 400, json: { statusCode: "400", message: "Synthetic rejection" } });
    }
    assert.equal(uploads.length, 2);
    assert.notEqual(path, uploads[0]);
    assert.equal(request.headers()["content-type"], "image/jpeg");
    assert.deepEqual(request.postDataBuffer(), replacementJpeg);
    return route.fulfill({ status: 200, json: { Key: "product-images/" + path } });
  });
  await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    assert.equal(++posts, 1);
    const row = route.request().postDataJSON();
    assert.equal(row.title, title);
    assert.equal(row.user_id, commerceCreatorId);
    assert.equal(row.image_url, origin + "/storage/v1/object/public/product-images/" + uploads[1]);
    return route.fulfill({ status: 201, json: { id: productId, catalog_product_id: null, catalog_variant_id: null } });
  });
  await page.route((url) => url.origin === origin &&
    ["/functions/v1/moderate-product-image", "/rest/v1/product_moderation"].includes(url.pathname),
  (route) => route.fulfill({ status: 201, json: { status: "approved" } }));
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(origin + "/upload");
  const draft = page.getByRole("textbox", { name: "Caption", exact: true });
  await draft.fill(title);
  const ready = text("Photo Ready");
  const choose = async (action, name, mimeType, buffer) => {
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), button(action).press("Enter")]);
    await picker.setFiles({ name, mimeType, buffer });
    await ready.waitFor();
  };
  await choose("Photo Library", "rejected.png", "image/png", fixtureAvatarPng);
  const publish = button("Publish to Feed");
  await publish.press("Enter");
  await text("Photo storage rejected the upload (400). No post was saved. Your draft is still here.").waitFor();
  assert.equal(posts, 0);
  assert.equal(uploads.length, 1);
  assert.equal(await button("Find this post").count(), 0);
  const alternative = button("Choose a different photo");
  await alternative.scrollIntoViewIfNeeded();
  const bounds = await alternative.boundingBox();
  assert.ok(bounds && bounds.height >= 44 && bounds.width >= 44);
  const [abandonedChooser] = await Promise.all([
    page.waitForEvent("filechooser"), alternative.press("Enter"),
  ]);
  await button("Keep current draft").press("Enter");
  await text("Kept your current photo.").waitFor();
  await abandonedChooser.setFiles({ name: "late-choice.jpg", mimeType: "image/jpeg", buffer: replacementJpeg });
  await alternative.waitFor();
  assert.equal(uploads.length, 1);
  assert.equal(posts, 0);
  assert.equal(await draft.inputValue(), title);

  await choose("Choose a different photo", "replacement.jpg", "image/jpeg", replacementJpeg);
  await alternative.waitFor({ state: "hidden" });
  await button("Change photo").and(page.locator(":focus")).waitFor();
  assert.notEqual(await publish.evaluate((element) => element === document.activeElement), true);
  assert.equal(await draft.inputValue(), title);
  assert.equal(posts, 0);
  assert.equal(uploads.length, 1, "choosing a replacement alone never uploads");
  await publish.press("Enter");
  await text("Post saved.").waitFor();
  assert.equal(uploads.length, 2);
  assert.equal(posts, 1);
}
