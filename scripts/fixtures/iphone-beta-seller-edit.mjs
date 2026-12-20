import { reportPostEditConfirmationProblem } from "./invite-ledger-recovery.mjs";
import assert from "node:assert/strict";
import { fixtureTitle, testerEmail, testerPassword, productId as otherListingId } from "./iphone-beta-backend.mjs";

export const ownedEditListingId = "00000000-0000-4000-8000-000000000007";
const userId = "00000000-0000-4000-8000-000000000001";

export async function exerciseSellerEdit({ page, origin, lateEdit = false }) {
  const original = {
    id: ownedEditListingId, user_id: userId, title: "Existing Seller Fixture",
    brand: "Original Studio", price: "39.90", category: "fashion",
    url: "https://fixture-store.example.invalid/original", image_url: null,
    created_at: "2026-01-01T00:00:00.000Z", catalog_product_id: null,
    catalog_variant_id: null, product_moderation: null,
  };
  const expected = {
    title: "Edited Seller Fixture", brand: "Updated Studio", price: "49.50",
    category: "outdoors", url: "https://fixture-store.example.invalid/updated",
  };
  const draft = Object.fromEntries(Object.entries(expected).map(([key, value]) => [key, "  " + value + "  "]));
  draft.url = "  fixture-store.example.invalid/updated  ";
  draft.category = "  OUTDOORS  ";
  const counts = { attempts: 0, writes: 0 };
  let current = original;
  let catalogUnavailable = true;
  let omitOwnedListing = false;
  let partialEdit = false;
  let partialWrites = 0;
  let simultaneousEdit = false;
  let conflictingAttempts = 0;
  const serverTitle = "Seller title saved elsewhere";
  const unsentTitle = "My competing title edit";
  const unsentBrand = "My independent brand edit";
  const nextTitle = "Title-only Seller Edit";
  const otherDevicePrice = "61.00";
  let holdingLastEdit = false;
  let releaseEdit;
  const releaseEditReply = new Promise((resolve) => { releaseEdit = resolve; });
  const lateTitle = "Old session edit response";
  const isProducts = (url) => url.origin === origin && url.pathname === "/rest/v1/products";

  const handleProducts = async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "GET") {
      if (catalogUnavailable) return route.fulfill({ status: 503, json: { code: "PGRST000" } });
      // Delegate to the normal loopback fixture first. Only add our own listing.
      const response = await route.fetch({ maxRedirects: 0 });
      assert.equal(response.status(), 200);
      const rows = await response.json();
      const seller = url.searchParams.get("user_id");
      const id = url.searchParams.get("id");
      if (!omitOwnedListing && (!seller || seller === "eq." + userId) && (!id || id === "eq." + current.id)) rows.push(current);
      return route.fulfill({ response, json: rows });
    }
    assert.equal(request.method(), "PATCH");
    assert.match(request.headers().authorization, /^Bearer .+/);
    assert.equal(url.searchParams.get("id"), "eq." + ownedEditListingId);
    assert.equal(url.searchParams.get("user_id"), "eq." + userId);
    if (holdingLastEdit) {
      assert.deepEqual(request.postDataJSON(), { title: lateTitle });
      await releaseEditReply;
      // The old write's reply arrives after a newer authoritative listing
      // snapshot is already visible in another session in the same browser.
      return route.fulfill({ status: 200, json: { ...current, title: lateTitle } });
    }
    if (simultaneousEdit) {
      assert.deepEqual(request.postDataJSON(), { title: unsentTitle, brand: unsentBrand });
      assert.equal(url.searchParams.get("title"), "eq." + nextTitle, "the touched field is checked atomically");
      conflictingAttempts++;
      current = { ...current, title: serverTitle };
      catalogUnavailable = true; // The immediate conflict refresh is temporarily unavailable.
      return route.fulfill({ status: 200, json: null });
    }
    if (partialEdit) {
      assert.deepEqual(request.postDataJSON(), { title: nextTitle });
      assert.equal(url.searchParams.get("title"), "eq." + expected.title);
      assert.equal(url.searchParams.get("price"), null, "an independent price edit cannot block a title-only write");
      // Simulate another legitimate seller session saving a separate field.
      current = { ...current, title: nextTitle, price: otherDevicePrice };
      partialWrites++;
      return route.fulfill({ status: 200, json: current });
    }
    assert.deepEqual(request.postDataJSON(), expected, "only the intended listing fields may be submitted");
    counts.attempts++;
    if (counts.attempts === 1) {
      return route.fulfill({ status: 503, json: { code: "PGRST000", message: "Offline fixture save unavailable" } });
    }
    current = { ...current, ...expected };
    counts.writes++;
    return route.fulfill({ status: 200, json: current });
  };

  const visible = (label) => page.getByText(label, { exact: true }).filter({ visible: true });
  const heading = visible("Edit post");
  const edit = visible("Edit Post");
  const save = visible("Save changes");
  const fields = {
    title: page.getByPlaceholder("Title", { exact: true }),
    brand: page.getByPlaceholder("Brand (optional)", { exact: true }),
    category: page.getByPlaceholder("Category", { exact: true }),
    price: page.getByPlaceholder("Price (optional)", { exact: true }),
    url: page.getByPlaceholder("Where to find it (optional link)", { exact: true }),
  };
  const assertValues = async (values) => {
    for (const [key, field] of Object.entries(fields)) assert.equal(await field.inputValue(), values[key], key);
  };
  const saveAndWait = async (status, doublePress = false) => {
    const [response] = await Promise.all([
      page.waitForResponse((reply) => isProducts(new URL(reply.url())) && reply.request().method() === "PATCH"),
      doublePress ? save.evaluate((label) => {
        const button = label.closest('[role="button"]') ?? label;
        button.click();
        button.click();
      }) : save.click(),
    ]);
    assert.equal(response.status(), status);
  };

  await page.route(isProducts, handleProducts);
  try {
    const ownedPath = "/" + ownedEditListingId;
    const editUrl = origin + "/edit" + ownedPath;
    await page.goto(editUrl);
    await visible("Couldn’t load this post to edit.").waitFor();
    assert.equal(await visible("Product not found").count(), 0);
    assert.equal(await fields.title.count(), 0);
    catalogUnavailable = false;
    await page.getByRole("button", { name: "Retry post", exact: true }).click();
    await heading.waitFor();
    await assertValues(original);
    assert.equal(page.url(), editUrl);

    // Existing ordinary detail screen is also an entry point to editing.
    await page.goto(origin + ownedPath);
    await visible(original.title).waitFor();
    await edit.click();
    await page.waitForURL(origin + "/edit" + ownedPath);
    await heading.waitFor();
    await assertValues(original);

    const refreshWouldWarn = () => page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    assert.equal(await refreshWouldWarn(), false, "clean editors leave without a browser warning");
    await fields.title.fill("  " + original.title + " ");
    await fields.price.fill("$00039.9");
    await fields.category.fill(original.category.toUpperCase());
    await fields.url.fill(original.url.replace(/^https:\/\//, ""));
    assert.equal(await refreshWouldWarn(), false, "equivalent listing values need no discard warning");
    await save.click();
    await visible("No changes to save.").waitFor();
    await assertValues(original);
    assert.deepEqual(counts, { attempts: 0, writes: 0 });
    const back = page.getByRole("button", { name: "← Back", exact: true });
    await fields.title.fill("Unsaved change for the Back check");
    assert.equal(await refreshWouldWarn(), true, "a dirty draft requests the browser warning");
    const browserBack = () => page.evaluate(() => window.history.back());
    const confirm = page.getByRole("heading", { name: "Discard unsaved changes?", exact: true });
    const keepEditing = page.getByRole("button", { name: "Keep editing", exact: true });
    await browserBack();
    await confirm.waitFor();
    await keepEditing.click();
    await confirm.waitFor({ state: "hidden" });
    await page.waitForURL(editUrl);
    assert.equal(await fields.title.inputValue(), "Unsaved change for the Back check");
    assert.equal(await refreshWouldWarn(), true);
    const dialog = page.getByRole("dialog", { name: "Discard unsaved changes?", exact: true });
    await back.press("Enter");
    await dialog.waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent === "Keep editing");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.activeElement?.textContent === "← Back");
    assert.equal(await fields.title.inputValue(), "Unsaved change for the Back check");
    assert.equal(page.url(), editUrl);
    await browserBack();
    await confirm.waitFor();
    await page.getByRole("button", { name: "Discard changes", exact: true }).click();
    await page.waitForURL(origin + ownedPath);
    await visible(original.title).waitFor();
    assert.deepEqual(counts, { attempts: 0, writes: 0 });
    await edit.click();
    await page.waitForURL(editUrl);
    await fields.title.waitFor();
    await assertValues(original);
    assert.equal(await refreshWouldWarn(), false, "leaving the old editor removes the browser warning");
    await fields.price.fill("-9");
    assert.equal(await refreshWouldWarn(), true, "an invalid edit still needs a discard warning");
    await fields.url.fill("https://name@fixture-store.example.invalid/item");
    const optionalDetails = page.getByRole("button", { name: "More details (optional)", exact: true });
    assert.equal(await optionalDetails.getAttribute("aria-expanded"), "true", "existing details start visible for the author");
    await optionalDetails.press("Enter");
    assert.equal(await fields.url.count(), 0);
    await save.click();
    await fields.url.waitFor();
    assert.equal(await optionalDetails.getAttribute("aria-expanded"), "true", "invalid details are brought back into view");
    await visible("Enter a price like 29.99, or leave it blank.").waitFor();
    await visible("Enter an HTTP(S) store link, like brand.com/product.").waitFor();
    const description = (field) => field.evaluate((node) =>
      (node.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean)
        .map((id) => document.getElementById(id)?.textContent).filter(Boolean));
    const priceBox = page.getByRole("textbox", { name: "Price (optional)", exact: true });
    const linkBox = page.getByRole("textbox", { name: "Where to find it (optional link)", exact: true });
    assert.equal(await priceBox.evaluate((node) => node === document.activeElement), true);
    assert.equal(await priceBox.getAttribute("aria-invalid"), "true");
    assert.deepEqual(await description(priceBox), ["Enter a price like 29.99, or leave it blank."]);
    assert.equal(await linkBox.getAttribute("aria-invalid"), "true");
    const linkHint = "Leave this blank if there’s no useful link to the same thing.";
    assert.ok((await description(linkBox)).includes("Enter an HTTP(S) store link, like brand.com/product."));
    assert.ok((await description(linkBox)).includes(linkHint));
    assert.notEqual(await linkBox.getAttribute("aria-required"), "true");
    assert.deepEqual(counts, { attempts: 0, writes: 0 });
    await priceBox.fill(draft.price);
    assert.equal(await priceBox.getAttribute("aria-describedby"), null);
    assert.equal(await linkBox.getAttribute("aria-invalid"), "true");
    for (const [key, field] of Object.entries(fields)) await field.fill(draft[key]);
    assert.equal(await linkBox.getAttribute("aria-invalid"), "false");
    assert.deepEqual(await description(linkBox), [linkHint]);

    // A failed refresh is not a deletion and must not discard the private draft.
    const refresh = page.getByRole("button", { name: "Refresh post", exact: true });
    const saveButton = page.getByRole("button", { name: "Save changes", exact: true });
    catalogUnavailable = true;
    await refresh.click();
    await visible("Couldn’t refresh this post. Your unsaved changes are still here.").waitFor();
    await assertValues(draft);
    assert.equal(await saveButton.isDisabled(), true);
    assert.deepEqual(counts, { attempts: 0, writes: 0 });
    catalogUnavailable = false;
    await page.getByRole("button", { name: "Retry post refresh", exact: true }).click();
    await refresh.waitFor();
    await assertValues(draft);

    await saveAndWait(503, true);
    await visible("We couldn’t confirm the post save. Your edits are still here.").waitFor();
    await visible("The latest post doesn’t match your draft. Review it before choosing whether to save again.").waitFor();
    await heading.waitFor();
    await assertValues(draft);
    assert.deepEqual(counts, { attempts: 1, writes: 0 }, "verification did not send a second save");
    assert.equal(current.title, original.title);
    await page.getByRole("button", { name: "Keep my edits", exact: true }).press("Enter");
    await assertValues(draft);
    assert.deepEqual(counts, { attempts: 1, writes: 0 }, "reviewing the verified old version did not write");
    await saveAndWait(200);
    await page.waitForURL(origin + ownedPath);
    await visible(expected.title).waitFor();
    await page.reload();
    await visible(expected.title).waitFor();
    await edit.click();
    await page.waitForURL(origin + "/edit" + ownedPath);
    await heading.waitFor();
    await assertValues(expected);
    assert.deepEqual(counts, { attempts: 2, writes: 1 });

    if (lateEdit) {
      const authTab = await page.context().newPage();
      try {
        await authTab.goto(origin + "/profile");
        await authTab.getByText(testerEmail, { exact: true }).waitFor();
        await fields.title.fill(lateTitle);
        holdingLastEdit = true;
        await Promise.all([
          page.waitForRequest((request) => isProducts(new URL(request.url())) && request.method() === "PATCH"),
          save.click(),
        ]);
        // The editor is still saving. Exercise an actual browser history
        // event, rather than the disabled in-app Back button.
        await page.evaluate(() => new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("Browser Back did not reach history")), 3_000);
          window.addEventListener("popstate", () => {
            clearTimeout(timer);
            requestAnimationFrame(() => requestAnimationFrame(resolve));
          }, { once: true });
          window.history.back();
        }));
        await page.waitForURL(editUrl);
        await heading.waitFor();
        assert.equal(await confirm.count(), 0, "Back cannot interrupt an active save");
        assert.equal(await fields.title.inputValue(), lateTitle);
        assert.equal(await refreshWouldWarn(), true);

        await authTab.getByText("Sign Out", { exact: true }).click();
        await visible("Not allowed").waitFor();
        assert.equal(await refreshWouldWarn(), false, "sign-out removes the old editor’s browser guard");
        await authTab.getByText("Sign In", { exact: true }).click();
        await authTab.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await authTab.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await authTab.getByRole("button", { name: "Sign in", exact: true }).click();
        await heading.waitFor();
        await assertValues(expected);

        const finished = page.waitForResponse((reply) => isProducts(new URL(reply.url())) && reply.request().method() === "PATCH");
        releaseEdit();
        assert.equal((await finished).status(), 200);
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(page.url(), editUrl, "an old reply cannot navigate the new session");
        await assertValues(expected);
        await page.getByRole("button", { name: "← Back", exact: true }).click();
        await page.waitForURL(origin + ownedPath);
        await visible(expected.title).waitFor();
        assert.equal(await visible(lateTitle).count(), 0, "a late reply cannot replace the new session's listing");
      } finally {
        releaseEdit();
        holdingLastEdit = false;
        await authTab.close();
      }
    }

    current = { ...current, price: "Contact seller" };
    await page.goto(editUrl);
    await heading.waitFor();
    assert.equal(await fields.price.inputValue(), "Contact seller");
    await save.click();
    await visible("No changes to save.").waitFor();
    assert.deepEqual(counts, { attempts: 2, writes: 1 });
    await fields.title.fill(nextTitle);
    partialEdit = true;
    await saveAndWait(200);
    await page.waitForURL(origin + ownedPath);
    await visible(nextTitle).waitFor();
    await visible("$" + otherDevicePrice).waitFor();
    assert.equal(partialWrites, 1);

    await page.goto(editUrl);
    await heading.waitFor();
    await fields.title.fill(unsentTitle);
    await fields.brand.fill(unsentBrand);
    simultaneousEdit = true;
    await saveAndWait(200);
    await visible("This post changed before your save. Your edits are still here.").waitFor();
    await visible("Couldn’t refresh this post. Your unsaved changes are still here.").waitFor();
    assert.equal(conflictingAttempts, 1);
    assert.equal(await saveButton.isDisabled(), true);
    assert.equal(await fields.title.inputValue(), unsentTitle);
    assert.equal(await fields.brand.inputValue(), unsentBrand);
    assert.equal(await visible(`Latest Title: ${serverTitle}`).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Use latest values", exact: true }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Keep my edits", exact: true }).count(), 0);
    catalogUnavailable = false;
    await page.getByRole("button", { name: "Retry post refresh", exact: true }).click();
    await visible(`Latest Title: ${serverTitle}`).waitFor();
    assert.equal(conflictingAttempts, 1, "Retry refresh cannot submit edits");
    assert.equal(await fields.title.inputValue(), unsentTitle);
    assert.equal(await saveButton.isDisabled(), true);
    await visible(`Your Title: ${unsentTitle}`).waitFor();
    await visible("Using the latest values only replaces the fields shown here.").waitFor();
    await page.getByRole("button", { name: "Use latest values", exact: true }).press("Enter");
    const applied = visible("Latest values applied. Other edits were kept.");
    await applied.waitFor();
    assert.equal(await applied.getAttribute("aria-live"), "polite");
    assert.equal(await fields.title.inputValue(), serverTitle);
    assert.equal(await fields.brand.inputValue(), unsentBrand);
    assert.equal(await fields.title.evaluate((node) => node === document.activeElement), true);
    assert.equal(partialWrites, 1, "checking a conflicting edit must not write it");
    assert.equal(conflictingAttempts, 1, "choosing the latest fields cannot submit edits");
    await fields.title.fill("Unsent edit on a removed listing");
    omitOwnedListing = true;
    await page.getByRole("button", { name: "Refresh post", exact: true }).click();
    await visible("Product not found").waitFor();
    assert.equal(await fields.title.count(), 0, "an authoritative removal cannot leave an editable stale listing");
    assert.equal(await save.count(), 0);
    assert.deepEqual(counts, { attempts: 2, writes: 1 });

    await page.goto(origin + "/" + otherListingId);
    await visible(fixtureTitle).waitFor();
    assert.equal(await edit.count(), 0, "another shopper’s listing has no edit action");
    // Opening the ordinary editor URL as a non-owner shows the read-only denial screen.
    await page.goto(origin + "/edit/" + otherListingId);
    await visible("Not allowed").waitFor();
    assert.equal(await save.count(), 0);
    assert.equal(await fields.title.count(), 0);
    assert.deepEqual(counts, { attempts: 2, writes: 1 });
  } finally {
    releaseEdit();
    await page.unroute(isProducts, handleProducts);
  }
}

export async function exerciseCaptionEditConflict({ page, origin, photoBytes, pendingSave }) {
  const id = ownedEditListingId;
  const detailUrl = origin + "/" + id;
  const editUrl = origin + "/edit/" + id;
  const imageUrl = origin + "/synthetic-caption-conflict.png";
  const originalTitle = "Unlinked desk light";
  const intendedTitle = "Brass desk light";
  const otherCaption = "The light now sits over the vise.";
  const competingCaption = "My draft from the other tab.";
  let current = {
    id, user_id: userId, title: originalTitle, caption: null, brand: "", price: null,
    url: null, category: "home", image_url: imageUrl, catalog_product_id: null, catalog_variant_id: null,
    created_at: "2026-01-01T00:00:00Z", product_moderation: { status: "approved", is_hidden: false, is_blurred: false },
  };
  const attempted = [];
  const applied = [];
  let heldSave = null;
  const context = page.context();
  const products = (url) => url.origin === origin && url.pathname === "/rest/v1/products";
  const picture = (url) => url.href === imageUrl;
  const servePicture = (route) => route.fulfill({ status: 200, contentType: "image/png", body: photoBytes });
  const respond = (route, json) => route.fulfill({ status: 200, json });
  const servePosts = async (route) => {
    const request = route.request();
    const params = new URL(request.url()).searchParams;
    if (request.method() === "GET") {
      if (params.has("id") && params.get("id") !== "eq." + id) return respond(route, []);
      return respond(route, [current]);
    }
    assert.equal(request.method(), "PATCH");
    assert.equal(params.get("user_id"), "eq." + userId);
    assert.equal(params.get("id"), "eq." + id);
    assert.match(request.headers().authorization ?? "", /local-fixture-not-a-signature$/);
    const patch = request.postDataJSON();
    const keys = Object.keys(patch).sort();
    assert.ok(keys.length && keys.every((key) => key === "title" || key === "caption"));
    attempted.push({ patch, priorCaption: params.get("caption"), priorTitle: params.get("title") });
    const held = heldSave;
    if (held) {
      held.started();
      await held.wait;
    }
    for (const key of keys) {
      const previous = current[key] === null ? "is.null" : "eq." + current[key];
      if (params.get(key) !== previous) return respond(route, null);
    }
    current = { ...current, ...patch };
    applied.push(patch);
    return respond(route, current);
  };
  const caption = (tab) => tab.getByPlaceholder("Photo caption (optional)", { exact: true });
  const title = (tab) => tab.getByPlaceholder("Title", { exact: true });
  const save = (tab) => tab.getByRole("button", { name: "Save changes", exact: true });
  const story = (tab, value) => tab.getByText(value, { exact: true }).filter({ visible: true });
  const submitWithPendingReceipt = async (writesAlreadyApplied) => {
    if (!pendingSave) return save(page).press("Enter");
    let started, release;
    const waitForWrite = new Promise((resolve) => { started = resolve; });
    const wait = new Promise((resolve) => { release = resolve; });
    heldSave = { started, wait };
    const startAttempts = attempted.length;
    const waiting = page.getByRole("status").filter({ hasText: "Still waiting for post save confirmation. No need to tap again." });
    try {
      await save(page).press("Enter");
      await waitForWrite;
      assert.equal(await save(page).isDisabled(), true);
      assert.equal(await page.getByRole("button", { name: "← Back", exact: true }).isDisabled(), true);
      if (pendingSave === "baseline") {
        await new Promise((resolve) => setTimeout(resolve, 7_000));
        assert.equal(await waiting.count(), 0);
      } else {
        await page.getByRole("status").filter({ hasText: "Saving your post changes…" }).waitFor();
        await waiting.waitFor({ timeout: 9_000 });
      }
      if (pendingSave === "ledger" && startAttempts === 1) {
        await reportPostEditConfirmationProblem(page, { origin, viewerId: userId });
        assert.equal(await waiting.isVisible(), true);
        assert.equal(await caption(page).inputValue(), competingCaption);
      }
      assert.equal(page.url(), editUrl);
      assert.equal(attempted.length, startAttempts + 1);
      assert.equal(applied.length, writesAlreadyApplied);
      assert.equal(await title(page).inputValue(), intendedTitle);
    } finally {
      heldSave = null;
      release();
    }
  };
  const secondTab = await context.newPage();
  await context.route(products, servePosts);
  await context.route(picture, servePicture);
  try {
    await page.goto(detailUrl);
    await page.getByRole("button", { name: "Edit Post", exact: true }).press("Enter");
    await page.waitForURL(editUrl);
    await caption(page).waitFor();
    assert.equal(await caption(page).inputValue(), "");
    await caption(page).fill(competingCaption);
    await title(page).fill(intendedTitle);

    await secondTab.goto(detailUrl);
    await secondTab.getByRole("button", { name: "Edit Post", exact: true }).press("Enter");
    assert.equal(await caption(secondTab).inputValue(), "");
    await caption(secondTab).fill(otherCaption);
    await save(secondTab).press("Enter");
    await secondTab.waitForURL(detailUrl);
    await story(secondTab, otherCaption).waitFor();
    assert.deepEqual(attempted[0], { patch: { caption: otherCaption }, priorCaption: "is.null", priorTitle: null });

    await submitWithPendingReceipt(1);
    await story(page, "This post changed before your save. Your edits are still here.").waitFor();
    assert.equal(await page.getByRole("status").filter({ hasText: "Still waiting for post save" }).count(), 0);
    await story(page, "Latest Photo caption (optional): " + otherCaption).waitFor();
    await story(page, "Your Photo caption (optional): " + competingCaption).waitFor();
    assert.equal(await caption(page).inputValue(), competingCaption);
    assert.equal(await title(page).inputValue(), intendedTitle);
    assert.equal(await save(page).isDisabled(), true);
    assert.equal(applied.length, 1, "the conflicting draft must not overwrite the newly saved caption");
    assert.equal(attempted[1].priorCaption, "is.null");

    await page.getByRole("button", { name: "Use latest values", exact: true }).press("Enter");
    await story(page, "Latest values applied. Other edits were kept.").waitFor();
    await caption(page).and(page.locator(":focus")).waitFor();
    assert.equal(await caption(page).inputValue(), otherCaption);
    assert.equal(await title(page).inputValue(), intendedTitle);
    assert.equal(attempted.length, 2, "reviewing the conflict is not a write");
    await submitWithPendingReceipt(1);
    await page.waitForURL(detailUrl);
    await story(page, otherCaption).waitFor();
    assert.deepEqual(attempted[2], { patch: { title: intendedTitle }, priorCaption: null, priorTitle: "eq." + originalTitle });
    assert.equal(current.title, intendedTitle);
    assert.equal(current.caption, otherCaption);

    await page.getByRole("button", { name: "Edit Post", exact: true }).press("Enter");
    await caption(page).fill("");
    await save(page).press("Enter");
    await page.waitForURL(detailUrl);
    await page.getByRole("heading", { name: intendedTitle, exact: true }).waitFor();
    assert.equal(await story(page, otherCaption).count(), 0);
    assert.deepEqual(attempted[3], { patch: { caption: null }, priorCaption: "eq." + otherCaption, priorTitle: null });
    assert.deepEqual(applied, [{ caption: otherCaption }, { title: intendedTitle }, { caption: null }]);
    assert.equal(current.price, null);
    assert.equal(current.url, null);
    assert.equal(current.image_url, imageUrl);
  } finally {
    await secondTab.close();
    await context.unroute(products, servePosts);
    await context.unroute(picture, servePicture);
  }
}

export async function exerciseTaggedCaptionEdit({ page, origin }) {
  const oldCaption = "My workbench lamp";
  const caption = "The light above my workbench";
  const story = "A separate story from an earlier version.";
  const original = {
    id: ownedEditListingId, user_id: userId, title: oldCaption, caption: story,
    brand: "Offline Studio", price: "$29", category: "home",
    url: "https://fixture-store.example.invalid/original", image_url: null,
    created_at: "2026-01-01T00:00:00.000Z", product_moderation: null,
  };
  let current = original;
  let writes = 0;
  const products = (url) => url.origin === origin && url.pathname === "/rest/v1/products";
  const handle = async (route) => {
    const request = route.request();
    const params = new URL(request.url()).searchParams;
    if (request.method() === "GET") {
      const fixture = await route.fetch({ maxRedirects: 0 });
      const rows = await fixture.json();
      if ((!params.get("id") || params.get("id") === "eq." + current.id) &&
        (!params.get("user_id") || params.get("user_id") === "eq." + userId)) rows.push(current);
      return route.fulfill({ response: fixture, json: rows });
    }
    assert.equal(request.method(), "PATCH");
    assert.equal(params.get("id"), "eq." + current.id);
    assert.equal(params.get("user_id"), "eq." + userId);
    const patch = request.postDataJSON();
    assert.equal(params.get("caption"), null);
    assert.equal(params.get("price"), null, "the hidden legacy price is outside the edit");
    if (writes === 0) {
      assert.equal(params.get("title"), "eq." + oldCaption);
      assert.deepEqual(patch, { title: caption }, "only the published caption's existing field changes");
    } else if (writes === 1) {
      assert.equal(params.get("title"), null);
      assert.deepEqual(patch, { brand: "", url: null }, "only visible optional details are cleared");
    } else {
      assert.equal(writes, 2, "only three deliberate saves are sent");
      assert.equal(params.get("title"), null);
      assert.equal(params.get("category"), "eq.home");
      assert.deepEqual(patch, { category: "uncategorized" }, "clearing a category does not retag the product");
    }
    writes++;
    current = { ...current, ...patch };
    return route.fulfill({ status: 200, json: current });
  };
  await page.route(products, handle);
  try {
    const editUrl = origin + "/edit/" + ownedEditListingId;
    await page.goto(editUrl);
    const field = page.getByRole("textbox", { name: "Caption", exact: true });
    await field.waitFor();
    assert.equal(await field.inputValue(), oldCaption);
    assert.equal(await field.evaluate((node) => node.tagName), "TEXTAREA");
    assert.equal(await field.getAttribute("maxlength"), "280");
    assert.equal(await page.getByRole("textbox", { name: "Title", exact: true }).count(), 0);
    assert.equal(await page.getByRole("textbox", { name: "Photo story (optional)", exact: true }).inputValue(), story);
    const save = page.getByRole("button", { name: "Save changes", exact: true });
    const clear = page.getByRole("button", { name: "Clear brand and link", exact: true });
    await clear.waitFor();
    assert.equal(await page.getByRole("textbox", { name: "Price (optional)", exact: true }).count(), 0);
    await clear.press("Enter");
    await page.getByText("Brand and link cleared in this draft. Save changes to update your post.", { exact: true }).waitFor();
    assert.equal(writes, 0, "clear and restore only edit the local draft");
    await page.getByRole("button", { name: "Restore optional details", exact: true }).press("Enter");
    assert.equal(await page.getByRole("textbox", { name: "Brand (optional)", exact: true }).inputValue(), original.brand);
    await field.fill(" ");
    await save.press("Enter");
    await page.getByText("Add a caption for your photo.", { exact: true }).waitFor();
    assert.equal(writes, 0);
    await field.fill(caption);
    const wrote = page.waitForResponse((response) => products(new URL(response.url())) && response.request().method() === "PATCH");
    await save.press("Enter");
    assert.equal((await wrote).status(), 200);
    await page.waitForURL((url) => url.origin === origin && url.href !== editUrl);
    await page.goto(origin + "/" + ownedEditListingId);
    await page.getByRole("heading", { name: caption, exact: true }).waitFor();
    assert.equal(current.caption, story);
    assert.equal(current.price, original.price);
    assert.equal(current.url, original.url);
    assert.equal(writes, 1);
    await page.goto(editUrl);
    await clear.waitFor();
    await clear.press("Enter");
    const removedDetails = page.waitForResponse((response) => products(new URL(response.url())) &&
      response.request().method() === "PATCH");
    await save.press("Enter");
    assert.equal((await removedDetails).status(), 200);
    await page.waitForURL((url) => url.origin === origin && url.href !== editUrl);
    assert.equal(current.title, caption);
    assert.equal(current.caption, story);
    assert.equal(current.price, original.price);
    assert.equal(current.brand, "");
    assert.equal(current.url, null);
    assert.equal(writes, 2);
    await page.goto(editUrl);
    const category = page.getByRole("textbox", { name: "Category (optional)", exact: true });
    await category.waitFor();
    assert.equal(await category.inputValue(), "home");
    await category.fill("");
    const clearedCategory = page.waitForResponse((response) => products(new URL(response.url())) &&
      response.request().method() === "PATCH");
    await save.press("Enter");
    assert.equal((await clearedCategory).status(), 200);
    await page.waitForURL((url) => url.origin === origin && url.href !== editUrl);
    await page.goto(editUrl);
    await category.waitFor();
    assert.equal(await category.inputValue(), "");
    await save.press("Enter");
    await page.getByText("No changes to save.", { exact: true }).waitFor();
    assert.equal(writes, 3);
    assert.equal(current.title, caption);
    assert.equal(current.caption, story);
    assert.equal(current.price, original.price);
    assert.equal(current.url, null);
    assert.equal(current.category, "uncategorized");
  } finally {
    await page.unroute(products, handle);
  }
}
