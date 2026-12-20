import assert from "node:assert/strict";
import { ownedEditListingId as id } from "./iphone-beta-seller-edit.mjs";

const creatorId = "00000000-0000-4000-8000-000000000001";

export async function exercisePostEditLostReceipt({ page, origin, photoBytes, mode }) {
  const original = "My old bench has a new light.";
  const desired = "I moved the light to the end of the bench.";
  const image = origin + "/offline-post-edit-receipt.png";
  const detail = origin + "/" + id;
  const editor = origin + "/edit/" + id;
  let current = {
    id, user_id: creatorId, title: "Bench light", caption: original, brand: "", price: null, url: null,
    category: "home", image_url: image, catalog_product_id: null, catalog_variant_id: null,
    created_at: "2026-01-01T00:00:00Z", product_moderation: { status: "approved", is_hidden: false, is_blurred: false },
  };
  let attempts = 0, writes = 0, readsAfterLostReply = 0;
  const products = (url) => url.origin === origin && url.pathname === "/rest/v1/products";
  const picture = (url) => url.href === image;
  const fulfillImage = (route) => route.fulfill({ status: 200, contentType: "image/png", body: photoBytes });
  const handle = async (route) => {
    const req = route.request();
    const query = new URL(req.url()).searchParams;
    if (req.method() === "GET") {
      if (attempts) {
        readsAfterLostReply++;
        if (mode === "read-retry" && readsAfterLostReply === 1) {
          return route.fulfill({ status: 503, json: { message: "Synthetic read outage after the lost write reply" } });
        }
      }
      return route.fulfill({ status: 200, json: query.has("id") && query.get("id") !== "eq." + id ? [] : [current] });
    }
    assert.equal(req.method(), "PATCH");
    assert.equal(query.get("id"), "eq." + id);
    assert.equal(query.get("user_id"), "eq." + creatorId);
    assert.equal(query.get("caption"), "eq." + original);
    assert.deepEqual(req.postDataJSON(), { caption: desired });
    attempts++;
    if (attempts === 1) {
      if (mode !== "not-applied") {
        current = { ...current, caption: desired };
        writes++;
      }
      return route.abort("failed");
    }
    assert.equal(mode, "not-applied");
    current = { ...current, caption: desired };
    writes++;
    return route.fulfill({ status: 200, json: current });
  };
  const visible = (text) => page.getByText(text, { exact: true }).filter({ visible: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const caption = page.getByPlaceholder("Photo caption (optional)", { exact: true });
  await page.route(products, handle);
  await page.route(picture, fulfillImage);
  try {
    await page.goto(detail);
    await button("Edit Post").press("Enter");
    await page.waitForURL(editor);
    await caption.fill(desired);
    await button("Save changes").press("Enter");
    if (mode === "baseline") {
      await visible("Couldn’t save those changes. Your edits are still here. Try again.").waitFor();
      assert.equal(readsAfterLostReply, 0);
      assert.equal(await caption.inputValue(), desired);
      assert.equal(attempts, 1);
      assert.equal(writes, 1);
      const read = page.waitForResponse((response) => products(new URL(response.url())) && response.request().method() === "GET");
      await button("Refresh post").press("Enter");
      await read;
      await page.waitForFunction(() => {
        const button = document.querySelector('[aria-label="Save changes"]');
        return button && button.getAttribute("aria-disabled") !== "true";
      });
      await button("Save changes").press("Enter");
      await visible("No changes to save.").waitFor();
      assert.equal(attempts, 1);
      return;
    }
    await visible("We couldn’t confirm the post save. Your edits are still here.").waitFor();
    if (mode === "read-retry") {
      await visible("Couldn’t refresh this post. Your unsaved changes are still here.").waitFor();
      assert.equal(await button("Save changes").isDisabled(), true);
      assert.equal(await caption.inputValue(), desired);
      assert.equal(attempts, 1);
      await button("Retry post refresh").press("Enter");
    }
    const review = mode === "not-applied"
      ? "The latest post doesn’t match your draft. Review it before choosing whether to save again."
      : "The latest post matches your edits. No need to submit again.";
    await visible(review).waitFor();
    assert.ok(readsAfterLostReply >= (mode === "read-retry" ? 2 : 1));
    assert.equal(await caption.inputValue(), desired);
    assert.equal(await button("Save changes").isDisabled(), true);
    assert.equal(attempts, 1);
    assert.equal(writes, mode === "not-applied" ? 0 : 1);
    if (mode === "not-applied") {
      await button("Keep my edits").press("Enter");
      await visible("Your edits were kept. Review them, then choose Save changes.").waitFor();
      assert.equal(attempts, 1);
      await button("Save changes").press("Enter");
    } else {
      await button("Done reviewing").press("Enter");
    }
    await page.waitForURL(detail);
    await visible(desired).waitFor();
    await page.waitForFunction((src) => [...document.images].some((image) =>
      image.src === src && image.complete && image.naturalWidth > 0), image);
    assert.equal(await button("Open Link").count(), 0);
    assert.equal(attempts, mode === "not-applied" ? 2 : 1);
    assert.equal(writes, 1);
    assert.equal(current.image_url, image);
    assert.equal(current.url, null);
  } finally {
    await page.unroute(products, handle);
    await page.unroute(picture, fulfillImage);
  }
}
