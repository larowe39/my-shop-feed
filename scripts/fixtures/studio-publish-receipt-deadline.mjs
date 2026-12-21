import assert from "node:assert/strict";
import { replacementJpeg } from "./staging-photo-replacement-jpeg.mjs";
import { commerceCreatorId, fixtureAvatarPng, productId } from "./iphone-beta-backend.mjs";

export const studioKeyboardReceiptFixtureId = "00000000-0000-4000-8000-000000001041";

export async function exerciseStudioPublishReceiptDeadline(page, origin, { fullLoop = false, touch = false, readTrouble = false, startAnother = false, focusRecovery = false, publishAnother = false } = {}) {
  if (touch) await page.setViewportSize({ width: 320, height: 540 });
  const activate = (control) => touch ? control.tap() : control.press("Enter");
  const receiptListingId = focusRecovery ? studioKeyboardReceiptFixtureId : productId;
  const title = "Synthetic workbench light";
  const revised = "Warm lamp above the vise";
  const anotherTitle = "Synthetic hand plane";
  const anotherId = "00000000-0000-4000-8000-000000001042";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const text = (name) => page.getByText(name, { exact: true }).filter({ visible: true });
  let release, releaseFirstRead;
  const heldRead = readTrouble ? new Promise((resolve) => { releaseFirstRead = resolve; }) : null;
  const held = new Promise((resolve) => { release = resolve; });
  let uploads = 0, insertAttempts = 0, editAttempts = 0, reads = 0, reviews = 0;
  let listing, objectPath, anotherListing, anotherObjectPath;
  const storage = "/storage/v1/object/product-images/";
  await page.route((url) => url.origin === origin && url.pathname.startsWith(storage), (route) => {
    assert.equal(route.request().method(), "POST");
    const count = ++uploads;
    assert.ok(count === 1 || (publishAnother && count === 2));
    const path = new URL(route.request().url()).pathname.slice(storage.length);
    assert.ok(path.startsWith(commerceCreatorId + "/"));
    if (count === 1) {
      assert.deepEqual(route.request().postDataBuffer(), fixtureAvatarPng);
      objectPath = path;
    } else {
      assert.deepEqual(route.request().postDataBuffer(), replacementJpeg);
      assert.notEqual(path, objectPath);
      anotherObjectPath = path;
    }
    return route.fulfill({ status: 200, json: { Key: "product-images/" + path } });
  });
  if (fullLoop) {
    await page.route((url) => url.origin === origin && url.pathname.startsWith("/storage/v1/object/public/product-images/"), (route) => {
      assert.equal(route.request().method(), "GET");
      assert.equal(route.request().url(), listing.image_url);
      return route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng });
    });
  }
  await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", async (route) => {
    const request = route.request(), query = new URL(request.url()).searchParams;
    if (request.method() === "POST") {
      const count = ++insertAttempts;
      const submitted = request.postDataJSON();
      if (publishAnother && count === 2) {
        assert.ok(anotherObjectPath);
        assert.equal(submitted.title, anotherTitle);
        assert.equal(submitted.user_id, commerceCreatorId);
        assert.equal(submitted.image_url, origin + "/storage/v1/object/public/product-images/" + anotherObjectPath);
        anotherListing = { id: anotherId, ...submitted };
        return route.fulfill({ status: 201, json: { id: anotherId, catalog_product_id: null, catalog_variant_id: null } });
      }
      assert.equal(count, 1);
      assert.equal(submitted.title, title);
      assert.equal(submitted.user_id, commerceCreatorId);
      assert.equal(submitted.image_url, origin + "/storage/v1/object/public/product-images/" + objectPath);
      listing = { ...submitted, id: receiptListingId, created_at: "2026-01-01T00:00:00Z", product_moderation: null };
      await held;
      return route.fulfill({ status: 201, json: { id: receiptListingId, catalog_product_id: null, catalog_variant_id: null } }).catch(() => {});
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
    if (listing) return route.fulfill({ status: 200, json: anotherListing ? [anotherListing, listing] : [listing] });
    return route.fallback();
  });
  await page.route((url) => url.origin === origin && (
    url.pathname === "/rest/v1/product_moderation" || url.pathname === "/functions/v1/moderate-product-image"
  ) && (!url.search || publishAnother), (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    reviews++;
    if (!publishAnother) return route.fallback();
    const request = route.request();
    if (new URL(request.url()).pathname === "/rest/v1/product_moderation") {
      assert.equal(request.postDataJSON().product_id, anotherId);
      return route.fulfill({ status: 201, body: "" });
    }
    assert.deepEqual(request.postDataJSON(), { productId: anotherId, imageUrl: anotherListing.image_url });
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
    await draft.fill(title);
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), activate(button("Photo Library"))]);
    await picker.setFiles({ name: "synthetic-workbench.png", mimeType: "image/png", buffer: fixtureAvatarPng });
    await text("Photo Ready").waitFor();
    await page.clock.install();
    const started = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname === "/rest/v1/products");
    await activate(button("Publish to Feed"));
    await started;
    await text("Photo uploaded. Saving your post…").waitFor();
    await page.clock.runFor(8_250);
    await text("Couldn’t confirm whether your post was published. Check your profile before posting again.").waitFor();
    assert.equal(await draft.inputValue(), title);
    assert.equal(await button("Publish to Feed").isDisabled(), true);
    assert.equal(await text("Post saved.").count(), 0);
    const find = button("Find this post");
    if (touch) {
      await page.setViewportSize({ width: 320, height: 360 });
      await find.scrollIntoViewIfNeeded();
      const bounds = await find.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 321);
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
    if (touch) assert.ok(await page.evaluate(() => window.fixtureReceiptTouches) >= (readTrouble ? 5 : 3),
      "the pending receipt path used touches, not just keyboard activation");
    if (startAnother) {
      await activate(button("Start another post"));
      await text("Start a new photo draft?").waitFor();
      await text("This clears the draft on this device. Your earlier post stays as it is.").waitFor();
      assert.equal(await draft.inputValue(), title);
      await activate(button("Keep this draft"));
      assert.equal(await draft.inputValue(), title);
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
      if (publishAnother) {
        const before = { ...listing };
        await draft.fill(anotherTitle);
        const [nextPicker] = await Promise.all([page.waitForEvent("filechooser"), activate(button("Photo Library"))]);
        await nextPicker.setFiles({ name: "synthetic-plane.jpg", mimeType: "image/jpeg", buffer: replacementJpeg });
        await text("Photo Ready").waitFor();
        const review = page.waitForResponse(response => response.status() === 200 &&
          new URL(response.url()).pathname === "/functions/v1/moderate-product-image");
        await activate(button("Publish to Feed"));
        await text("Post saved.").waitFor();
        await review;
        assert.deepEqual({ uploads, insertAttempts, editAttempts, reviews, reads },
          { uploads: 2, insertAttempts: 2, editAttempts: 0, reviews: 2, reads: 1 });
        assert.deepEqual(listing, before);
        assert.notEqual(anotherListing.image_url, listing.image_url);
        return;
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
      await page.goto(origin + "/search");
      const query = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
      await query.fill("warm lamp");
      await button("Filter results to photos").press("Enter");
      await button("Open " + revised).press("Enter");
      await page.waitForURL(origin + "/" + receiptListingId);
      await page.getByRole("heading", { name: revised, exact: true }).waitFor();
      await page.locator(`img[src="${sourcePhoto}"]`).filter({ visible: true }).first().evaluate((image) => image.decode());
      assert.equal(await button("Edit Post").count(), 0);
      assert.equal(await button("Open Link").count(), 0);
      assert.deepEqual({ uploads, insertAttempts, editAttempts }, { uploads: 1, insertAttempts: 1, editAttempts: 1 });
      assert.equal(listing.image_url, sourcePhoto);
    }
  } finally {
    releaseFirstRead?.();
    release();
  }
}

export async function exerciseStudioPhotoStorageDeadline(page, origin) {
  const title = "Synthetic lamp storage test";
  const button = (name) => page.getByRole("button", { name, exact: true });
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const paths = [];
  let posts = 0;
  const storage = "/storage/v1/object/product-images/";
  await page.route((url) => url.origin === origin && url.pathname.startsWith(storage), async (route) => {
    assert.equal(route.request().method(), "POST");
    assert.deepEqual(route.request().postDataBuffer(), fixtureAvatarPng);
    assert.equal(route.request().headers()["x-upsert"], "false");
    const file = new URL(route.request().url()).pathname.slice(storage.length);
    paths.push(file);
    if (paths.length === 1) await held;
    if (paths.length === 2) assert.notEqual(paths[0], paths[1], "explicit retry must not overwrite an earlier upload");
    return route.fulfill({ status: 200, json: { Key: "product-images/" + file } }).catch(() => {});
  });
  await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    assert.equal(++posts, 1);
    const body = route.request().postDataJSON();
    assert.equal(body.title, title);
    assert.equal(body.user_id, commerceCreatorId);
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
    await page.clock.install();
    const started = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname.startsWith(storage));
    await button("Publish to Feed").press("Enter");
    await started;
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
