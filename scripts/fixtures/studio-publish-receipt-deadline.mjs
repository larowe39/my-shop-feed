import assert from "node:assert/strict";
import { commerceCreatorId, fixtureAvatarPng, productId } from "./iphone-beta-backend.mjs";

export async function exerciseStudioPublishReceiptDeadline(page, origin, { fullLoop = false } = {}) {
  const title = "Synthetic workbench light";
  const revised = "Warm lamp above the vise";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const text = (name) => page.getByText(name, { exact: true }).filter({ visible: true });
  let release;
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
      assert.equal(++insertAttempts, 1);
      const submitted = request.postDataJSON();
      assert.equal(submitted.title, title);
      assert.equal(submitted.user_id, commerceCreatorId);
      assert.equal(submitted.image_url, origin + "/storage/v1/object/public/product-images/" + objectPath);
      listing = { ...submitted, id: productId, created_at: "2026-01-01T00:00:00Z", product_moderation: null };
      await held;
      return route.fulfill({ status: 201, json: { id: productId, catalog_product_id: null, catalog_variant_id: null } }).catch(() => {});
    }
    if (request.method() === "PATCH") {
      assert.equal(fullLoop, true);
      assert.equal(++editAttempts, 1);
      assert.equal(query.get("id"), "eq." + productId);
      assert.equal(query.get("user_id"), "eq." + commerceCreatorId);
      assert.equal(query.get("title"), "eq." + title);
      assert.deepEqual(request.postDataJSON(), { title: revised });
      listing = { ...listing, title: revised };
      return route.fulfill({ status: 503, json: { message: "Synthetic edit reply lost after commit" } });
    }
    if (query.get("select") === "id,user_id,image_url") {
      assert.equal(query.get("user_id"), "eq." + commerceCreatorId);
      assert.equal(query.get("image_url"), "eq." + listing.image_url);
      assert.equal(++reads, 1);
      return route.fulfill({ status: 200, json: [{ id: listing.id, user_id: listing.user_id, image_url: listing.image_url }] });
    }
    if (listing) return route.fulfill({ status: 200, json: [listing] });
    return route.fallback();
  });
  await page.route((url) => url.origin === origin && (
    url.pathname === "/rest/v1/product_moderation" || url.pathname === "/functions/v1/moderate-product-image"
  ) && !url.search, (route) => {
    if (route.request().method() === "POST") reviews++;
    return route.fallback();
  });
  try {
    await page.goto(origin + "/upload");
    const draft = page.getByRole("textbox", { name: "Caption", exact: true });
    await draft.fill(title);
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), button("Photo Library").press("Enter")]);
    await picker.setFiles({ name: "synthetic-workbench.png", mimeType: "image/png", buffer: fixtureAvatarPng });
    await text("Photo Ready").waitFor();
    await page.clock.install();
    const started = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname === "/rest/v1/products");
    await button("Publish to Feed").press("Enter");
    await started;
    await text("Photo uploaded. Saving your post…").waitFor();
    await page.clock.runFor(8_250);
    await text("Couldn’t confirm whether your post was published. Check your profile before posting again.").waitFor();
    assert.equal(await draft.inputValue(), title);
    assert.equal(await button("Publish to Feed").isDisabled(), true);
    assert.equal(await text("Post saved.").count(), 0);
    await button("Find this post").press("Enter");
    await text("Found your earlier post. Nothing was posted again.").waitFor();
    release();
    assert.equal(await button("Publish to Feed").isDisabled(), true);
    assert.equal(await draft.inputValue(), title);
    assert.equal(uploads, 1);
    assert.equal(insertAttempts, 1);
    assert.equal(reads, 1);
    assert.equal(reviews, 0);
    if (fullLoop) {
      // Simulate the separate moderation approval in the disposable fixture
      // only. Neither verifying a receipt nor editing the caption approves it.
      listing = { ...listing, product_moderation: { status: "approved", is_hidden: false, is_blurred: false } };
      const sourcePhoto = listing.image_url;
      await button("View earlier post").press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("heading", { name: title, exact: true }).waitFor();
      await button("Edit Post").press("Enter");
      await page.waitForURL(origin + "/edit/" + productId);
      await page.getByPlaceholder("Caption", { exact: true }).fill(revised);
      await button("Save changes").press("Enter");
      await text("The latest post matches your edits. No need to submit again.").waitFor();
      assert.equal(await button("Save changes").isDisabled(), true);
      await button("Done reviewing").press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("heading", { name: revised, exact: true }).waitFor();

      await page.goto(origin + "/profile");
      await button("Sign Out").press("Enter");
      await text("You’re not signed in.").waitFor();
      await page.goto(origin + "/search");
      const query = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
      await query.fill("warm lamp");
      await button("Filter results to photos").press("Enter");
      await button("Open " + revised).press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("heading", { name: revised, exact: true }).waitFor();
      await page.locator(`img[src="${sourcePhoto}"]`).filter({ visible: true }).first().evaluate((image) => image.decode());
      assert.equal(await button("Edit Post").count(), 0);
      assert.equal(await button("Open Link").count(), 0);
      assert.deepEqual({ uploads, insertAttempts, editAttempts }, { uploads: 1, insertAttempts: 1, editAttempts: 1 });
      assert.equal(listing.image_url, sourcePhoto);
    }
  } finally {
    release();
  }
}
