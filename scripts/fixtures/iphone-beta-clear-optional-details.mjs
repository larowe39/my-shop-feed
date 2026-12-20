import assert from "node:assert/strict";
import { commerceBuyerEmail, commerceCreatorId, sellerId, testerEmail, testerPassword } from "./iphone-beta-backend.mjs";

export async function exerciseClearOptionalDetails({ author, authorContext, browser, origin, photoId, photoPaths, state, failures, recheckOpenSource = false }) {
  assert.equal(new URL(origin).hostname, "127.0.0.1", "this fixture must stay on loopback");
  assert.ok(photoPaths.length >= 2);
  const photoTitle = "Fixture Brass Workbench Light";
  const updatedTitle = "Fixture Restored Brass Workbench Light";
  const story = "The shade gives my bench even light.";
  const originalBrand = "Fixture Retired Brand";
  const otherBrand = "Fixture Loom Studio";
  const originalPrice = "36.50";
  const originalLink = "https://fixture-store.example.invalid/brass";
  const detail = origin + "/" + photoId;
  const toBrand = origin + "/brand/" + encodeURIComponent(originalBrand);
  const creatorPhoto = {
    id: photoId, title: photoTitle, caption: story, brand: originalBrand, price: originalPrice, url: originalLink,
    category: "home", image_url: origin + photoPaths[0], user_id: commerceCreatorId,
    product_moderation: { status: "approved", is_hidden: false, is_blurred: false },
  };
  let current = { ...creatorPhoto };
  const neighbor = {
    ...creatorPhoto,
    id: "00000000-0000-4000-8000-000000000087",
    title: "Fixture Loom Work Apron", caption: "A separate apron hanging by the vise.",
    brand: otherBrand, price: null, url: null, image_url: origin + photoPaths[1], user_id: sellerId,
  };
  let editAttempts = 0;
  let edits = 0;
  const catalogPath = (url) => url.origin === origin && url.pathname === "/rest/v1/products";
  const catalogRead = (route) => {
    assert.equal(route.request().method(), "GET");
    const filter = new URL(route.request().url()).searchParams;
    const id = filter.get("id");
    const authorId = filter.get("user_id");
    return route.fulfill({ status: 200, json: [current, neighbor].filter((row) =>
      (!id || id === "eq." + row.id) && (!authorId || authorId === "eq." + row.user_id)) });
  };
  await authorContext.route(catalogPath, async (route) => {
    if (route.request().method() !== "PATCH") return catalogRead(route);
    const request = route.request();
    const where = new URL(request.url()).searchParams;
    assert.ok(request.headers().authorization);
    assert.equal(where.get("id"), "eq." + photoId);
    assert.equal(where.get("user_id"), "eq." + commerceCreatorId);
    assert.equal(where.get("brand"), "eq." + originalBrand);
    assert.equal(where.get("price"), "eq." + originalPrice);
    assert.equal(where.get("url"), "eq." + originalLink);
    assert.equal(where.has("title"), false, "removing optional details must not compare unrelated fields");
    assert.equal(where.has("caption"), false, "the story is separate from optional shopping details");
    assert.deepEqual(request.postDataJSON(), { brand: "", price: null, url: null });
    if (++editAttempts === 1) return route.fulfill({ status: 503, json: { message: "Synthetic edit interruption" } });
    current = { ...current, ...request.postDataJSON() };
    edits++;
    return route.fulfill({ status: 200, json: current });
  });
  const viewerContext = await browser.newContext({ viewport: { width: 375, height: 680 }, serviceWorkers: "block" });
  await viewerContext.route((url) => url.origin !== origin, (route) => {
    failures.push("Unexpected external request in photo-only edit fixture");
    return route.abort();
  });
  await viewerContext.routeWebSocket(/.*/, (socket) => {
    failures.push("Unexpected WebSocket in photo-only edit fixture");
    socket.close();
  });
  let releaseCatalog;
  let waitingForCatalog;
  let holdViewerCatalog;
  let rejectNextViewerCatalog = false;
  await viewerContext.route(catalogPath, async (route) => {
    if (holdViewerCatalog) {
      waitingForCatalog?.();
      await holdViewerCatalog;
    }
    if (rejectNextViewerCatalog) {
      rejectNextViewerCatalog = false;
      return route.fulfill({ status: 400, json: { code: "fixture_catalog", message: "Synthetic catalog check failure" } });
    }
    return catalogRead(route);
  });
  const viewer = await viewerContext.newPage();
  viewer.on("pageerror", (error) => failures.push(error.message));
  const text = (page, value) => page.getByText(value, { exact: true }).filter({ visible: true });
  const key = (page, value) => page.getByRole("button", { name: value, exact: true });
  const signIn = async (page, email) => {
    await page.goto(origin + "/sign-in");
    await page.getByPlaceholder("Email", { exact: true }).fill(email);
    await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
    await key(page, "Sign in").press("Enter");
    await page.waitForURL(origin + "/");
  };
  const watchResponse = (page, pathname, method) => page.waitForResponse((reply) =>
    new URL(reply.url()).pathname === pathname && reply.request().method() === method);
  const savedPhoto = key(viewer, `Remove ${updatedTitle} from Saved`);
  const photoLoaded = (page) => page.waitForFunction((source) => [...document.images].some((image) =>
    image.src === source && image.complete && image.naturalWidth === 320), creatorPhoto.image_url);
  try {
    await signIn(author, testerEmail);
    await signIn(viewer, commerceBuyerEmail);
    await viewer.goto(detail);
    await key(viewer, `Browse brand: ${originalBrand}`).waitFor();
    await key(viewer, "Open Link").waitFor();
    await text(viewer, story).waitFor();
    await photoLoaded(viewer);
    const save = key(viewer, "Save product");
    const [failedSave] = await Promise.all([watchResponse(viewer, "/rest/v1/product_saves", "POST"), save.press("Enter")]);
    assert.equal(failedSave.status(), 503);
    await viewer.getByRole("alert").filter({ hasText: "Couldn’t update your save" }).waitFor();
    const [confirmedSave] = await Promise.all([watchResponse(viewer, "/rest/v1/product_saves", "POST"), save.press("Enter")]);
    assert.equal(confirmedSave.status(), 201);
    await key(viewer, "Remove saved product").waitFor();

    if (recheckOpenSource) {
      rejectNextViewerCatalog = true;
      const [failedRead] = await Promise.all([
        watchResponse(viewer, "/rest/v1/products", "GET"),
        key(viewer, "Check optional source link").press("Enter"),
      ]);
      assert.equal(failedRead.status(), 400);
      await text(viewer, "Couldn’t load this listing right now.").waitFor();
      assert.equal(await key(viewer, "Open Link").count(), 0, "a failed refresh must not leave a stale destination actionable");
      assert.equal(await key(viewer, "Share store link").count(), 0);
      assert.equal(await text(viewer, "This photo no longer has an external link.").count(), 0,
        "a catalog error cannot claim the author removed the link");
      const retry = key(viewer, "Retry listing");
      await retry.and(viewer.locator(":focus")).waitFor();
      await retry.press("Enter");
      await text(viewer, story).waitFor();
      await key(viewer, "Open Link").waitFor();
      await key(viewer, "Remove saved product").waitFor();
      await photoLoaded(viewer);
    }

    if (recheckOpenSource) {
      const check = key(viewer, "Check optional source link");
      await check.press("Enter");
      const unchanged = text(viewer, "Source link refreshed. The external site wasn’t opened.");
      await unchanged.waitFor();
      assert.equal(await unchanged.getAttribute("aria-live"), "polite");
      const revised = "https://revised-fixture-source.example.invalid/bench?part=11&color=brass";
      await viewer.evaluate((allowed) => {
        const nativeOpen = window.open;
        window.fixtureOpenedSources = [];
        window.open = (url, ...rest) => {
          if (String(url) === allowed) {
            window.fixtureOpenedSources.push(String(url));
            return null;
          }
          return nativeOpen.call(window, url, ...rest);
        };
      }, revised);
      current = { ...current, url: revised };
      await check.press("Enter");
      const changed = text(viewer, "The source link changed. Review it before opening.");
      await changed.waitFor();
      await text(viewer, "External site: revised-fixture-source.example.invalid").waitFor();
      assert.equal(await changed.getAttribute("aria-live"), "polite");
      await check.and(viewer.locator(":focus")).waitFor();
      assert.deepEqual(await viewer.evaluate(() => window.fixtureOpenedSources), []);
      assert.equal(state.commerceBuyerShopClicks, 0, "metadata refresh does not count as a visit or click");
      const [opened] = await Promise.all([
        viewer.waitForResponse((res) => new URL(res.url()).pathname === "/rest/v1/user_events" &&
          res.request().method() === "POST" && res.request().postDataJSON()?.event_type === "shop_click"),
        key(viewer, "Open Link").press("Enter"),
      ]);
      assert.equal(opened.status(), 201);
      await viewer.waitForFunction(() => window.fixtureOpenedSources.length === 1);
      assert.deepEqual(await viewer.evaluate(() => window.fixtureOpenedSources), [revised]);
      assert.equal(state.commerceBuyerShopClicks, 1, "only the deliberate mock opening records an attempt");
      current = { ...current, url: originalLink };
      await check.press("Enter");
      await text(viewer, "External site: fixture-store.example.invalid").waitFor();
      await key(viewer, "Remove saved product").waitFor();
      await photoLoaded(viewer);
    }

    const enterEdit = async () => {
      await key(author, "Edit Post").press("Enter");
      await author.waitForURL(origin + "/edit/" + photoId);
      const optional = key(author, "More details (optional)");
      if (await optional.getAttribute("aria-expanded") !== "true") await optional.press("Enter");
    };
    await author.goto(detail);
    await enterEdit();
    const fields = ["Brand (optional)", "Price (optional)", "Where to find it (optional link)"]
      .map((label) => author.getByPlaceholder(label, { exact: true }));
    assert.deepEqual(await Promise.all(fields.map((field) => field.inputValue())), [originalBrand, originalPrice, originalLink]);
    const clear = key(author, "Clear brand, price and link");
    const restore = key(author, "Restore optional details");
    await clear.press("Enter");
    await text(author, "Brand, price, and link cleared in this draft. Save changes to update your post.").waitFor();
    await restore.and(author.locator(":focus")).waitFor();
    assert.deepEqual(await Promise.all(fields.map((field) => field.inputValue())), ["", "", ""]);
    assert.equal(editAttempts, 0, "clearing a draft writes nothing");
    assert.equal(current.brand, originalBrand);
    await key(author, "← Back").press("Enter");
    await author.getByRole("dialog", { name: "Discard unsaved changes?", exact: true }).waitFor();
    await key(author, "Discard changes").press("Enter");
    await author.waitForURL(detail);
    await key(author, `Browse brand: ${originalBrand}`).waitFor();
    await key(author, "Open Link").waitFor();
    assert.equal(editAttempts, 0, "discarding a clear also writes nothing");
    await enterEdit();
    await fields[1].fill("37.25");
    await clear.press("Enter");
    await restore.press("Enter");
    await clear.and(author.locator(":focus")).waitFor();
    assert.deepEqual(await Promise.all(fields.map((field) => field.inputValue())), [originalBrand, "37.25", originalLink]);
    assert.equal(editAttempts, 0, "restoring a draft also writes nothing");
    await clear.press("Enter");
    const commit = key(author, "Save changes");
    const [failedEdit] = await Promise.all([watchResponse(author, "/rest/v1/products", "PATCH"), commit.press("Enter")]);
    assert.equal(failedEdit.status(), 503);
    await text(author, "We couldn’t confirm the post save. Your edits are still here.").waitFor();
    await text(author, "The latest post doesn’t match your draft. Review it before choosing whether to save again.").waitFor();
    const keep = key(author, "Keep my edits");
    await keep.waitFor();
    assert.equal(await commit.isEnabled(), false, "a missing write confirmation must be reviewed before retry");
    assert.deepEqual(await Promise.all(fields.map((field) => field.inputValue())), ["", "", ""]);
    assert.equal(current.brand, originalBrand, "a failed write is not a published removal");
    assert.equal(editAttempts, 1, "verification reads must not replay the previous change");
    // The clearing draft must not replay a stale title from a separate editor.
    current = { ...current, title: updatedTitle };
    await keep.press("Enter");
    await text(author, "Your edits were kept. Review them, then choose Save changes.").waitFor();
    assert.equal(editAttempts, 1, "keeping a draft doesn't submit it");
    const [savedEdit] = await Promise.all([watchResponse(author, "/rest/v1/products", "PATCH"), commit.press("Enter")]);
    assert.equal(savedEdit.status(), 200);
    await author.waitForURL(detail);
    await author.getByRole("heading", { name: updatedTitle, exact: true }).waitFor();
    await photoLoaded(author);
    assert.deepEqual(current, { ...creatorPhoto, title: updatedTitle, brand: "", price: null, url: null });

    if (recheckOpenSource) {
      await viewer.evaluate(() => { window.fixtureSourceDocument = true; });
      const check = key(viewer, "Check optional source link");
      await check.waitFor();
      assert.equal(await key(viewer, "Open Link").isEnabled(), true, "the cached view is still open before checking");
      holdViewerCatalog = new Promise((resolve) => { releaseCatalog = resolve; });
      const requested = new Promise((resolve) => { waitingForCatalog = resolve; });
      await check.focus();
      const previousOpen = await key(viewer, "Open Link").elementHandle();
      await check.evaluate((button, previous) => {
        button.click();
        previous?.click();
      }, previousOpen);
      await requested;
      await text(viewer, "Checking link…").waitFor();
      assert.equal(await key(viewer, "Open Link").isDisabled(), true);
      assert.equal(await key(viewer, "Share store link").isDisabled(), true);
      assert.equal(await check.getAttribute("aria-busy"), "true");
      releaseCatalog();
      holdViewerCatalog = undefined;
      await text(viewer, "This photo no longer has an external link.").waitFor();
      await key(viewer, "Refresh photo details").and(viewer.locator(":focus")).waitFor();
      assert.equal(await viewer.evaluate(() => window.fixtureSourceDocument), true, "the viewer remains in the same document");
      assert.equal(viewer.url(), detail);
    } else {
      await viewer.reload();
    }
    await viewer.getByRole("heading", { name: updatedTitle, exact: true }).waitFor();
    await key(viewer, "Remove saved product").waitFor();
    await photoLoaded(viewer);
    await text(viewer, story).waitFor();
    assert.equal(await key(viewer, "Open Link").count(), 0);
    assert.equal(await key(viewer, `Browse brand: ${originalBrand}`).count(), 0);
    assert.equal(await viewer.getByTestId("listing-main-price").count(), 0);
    if (recheckOpenSource) {
      const refreshPhoto = key(viewer, "Refresh photo details");
      await refreshPhoto.press("Enter");
      await text(viewer, "Photo details refreshed.").waitFor();
      assert.equal(await key(viewer, "Open Link").count(), 0);
      current = { ...current, url: "https://fixture-added-source.example.invalid/restored" };
      await refreshPhoto.press("Enter");
      await text(viewer, "An optional source link was added.").waitFor();
      await text(viewer, "External site: fixture-added-source.example.invalid").waitFor();
      await key(viewer, "Check optional source link").and(viewer.locator(":focus")).waitFor();
      assert.equal(state.commerceBuyerShopClicks, 1, "appearance of a source is not another click");
      await key(viewer, "Remove saved product").waitFor();
      assert.equal(viewer.url(), detail);
      await photoLoaded(viewer);
    }
    await viewer.goto(toBrand);
    await text(viewer, "No posts from this brand").waitFor();
    assert.equal(await key(viewer, `Open ${updatedTitle}`).count(), 0);

    await viewer.goto(origin + "/search");
    const search = viewer.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
    await search.fill(otherBrand);
    await key(viewer, "Filter results to brands").press("Enter");
    await viewer.getByText(otherBrand, { exact: true }).filter({ visible: true }).waitFor();
    await search.fill(updatedTitle);
    await key(viewer, "Filter results to photos").press("Enter");
    await key(viewer, `Open ${updatedTitle}`).waitFor();
    await viewer.goto(origin + "/profile");
    await savedPhoto.waitFor();
    await viewer.reload();
    await savedPhoto.waitFor();
    assert.equal(editAttempts, 2);
    assert.equal(edits, 1);
    assert.equal(state.commerceBuyerSaves, 1);
    assert.equal(state.commerceBuyerSaveAttempts, 2);
    assert.equal(state.commerceBuyerSignIns, 1);
    assert.equal(state.commerceBuyerShopClicks, recheckOpenSource ? 1 : 0);
    assert.deepEqual(failures, []);
  } finally {
    releaseCatalog?.();
    await viewerContext.close();
  }
}
