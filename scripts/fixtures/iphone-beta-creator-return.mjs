import assert from "node:assert/strict";

const products = "/rest/v1/products";
const pending = "/rest/v1/product_moderation";
const moderate = "/functions/v1/moderate-product-image";
const storage = "/storage/v1/object/product-images/";

// Use a fresh browser context for each author, with no shared sign-in or drafts.
// The caller has already installed the loopback-only network guard.
export async function publishReturningCreatorPhoto(page, { origin, authorId, email, password, postId, title, caption, bytes, createdAt, retryImage = false, requiresAccount = false, singleCaptionComposer = false, holdApproval = false }) {
  let attempts = 0;
  let successfulUpload;
  let post;
  let moderationRows = 0;
  let approvals = 0;
  const json = (route, status, body) => route.fulfill({ status, json: body });
  const text = (label) => page.getByText(label, { exact: true }).filter({ visible: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.route((url) => url.origin === origin && (url.pathname.startsWith(storage) ||
    [products, pending, moderate].includes(url.pathname)), async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== "POST") return route.fallback();
    assert.ok(request.headers().authorization?.startsWith("Bearer "), "only the signed-in creator sends writes");
    if (url.pathname.startsWith(storage)) {
      assert.ok(url.pathname.startsWith(storage + authorId + "/"));
      assert.deepEqual(request.postDataBuffer(), bytes);
      attempts++;
      if (retryImage && attempts === 1) return json(route, 400, { statusCode: "400", message: "Synthetic photo upload interruption" });
      assert.equal(successfulUpload, undefined, "one successful upload for one post");
      successfulUpload = url.pathname.slice(storage.length);
      return json(route, 200, { Key: "product-images/" + successfulUpload });
    }
    if (url.pathname === products) {
      assert.ok(successfulUpload, "the published photo must have been uploaded");
      assert.equal(post, undefined, "one insert for this photo");
      const row = request.postDataJSON();
      assert.deepEqual(row, { title, brand: "", price: null, url: null, category: "home",
        ...(singleCaptionComposer ? {} : { caption }),
        user_id: authorId, image_url: origin + "/storage/v1/object/public/product-images/" + successfulUpload,
        catalog_product_id: null, catalog_variant_id: null });
      post = { ...row, id: postId, created_at: createdAt, product_moderation: null };
      return json(route, 201, { id: postId, catalog_product_id: null, catalog_variant_id: null });
    }
    if (url.pathname === pending) {
      assert.deepEqual(request.postDataJSON(), { product_id: postId, status: "pending", is_blurred: false, is_hidden: false });
      moderationRows++;
      return route.fulfill({ status: 201 });
    }
    assert.equal(url.pathname, moderate);
    assert.equal(request.postDataJSON().productId, postId);
    assert.equal(request.postDataJSON().imageUrl, post.image_url);
    approvals++;
    if (holdApproval) {
      post.product_moderation = { product_id: postId, status: "pending", is_hidden: false, is_blurred: false };
      return json(route, 503, { code: "synthetic_moderation_unavailable" });
    }
    post.product_moderation = { product_id: postId, status: "approved", is_hidden: false, is_blurred: false };
    return json(route, 200, { ok: true });
  });

  if (requiresAccount) {
    await page.goto(origin + "/sign-in?upload=1");
    await page.getByRole("heading", { name: "PENCHANT · Account required", exact: true }).waitFor();
  } else {
    await page.goto(origin + "/upload");
    await button("Sign In").click();
  }
  await page.getByPlaceholder("Email", { exact: true }).fill(email);
  await page.getByPlaceholder("Password", { exact: true }).fill(password);
  await button("Sign in").click();
  await page.waitForURL(origin + "/upload");
  const titleInput = page.getByPlaceholder("e.g. The lamp over my workbench");
  await titleInput.waitFor();
  assert.equal(await titleInput.inputValue(), "");
  // Keep Expo's real picker and FileReader in the path; replace only the
  // operating-system selection UI, which can cancel in a headless session.
  await page.evaluate(({ data }) => {
    const dispatch = HTMLInputElement.prototype.dispatchEvent;
    const hadOwnDispatch = Object.hasOwn(HTMLInputElement.prototype, "dispatchEvent");
    HTMLInputElement.prototype.dispatchEvent = function (event) {
      if (event.type !== "click" || this.type !== "file" || this.dataset.testid !== "file-input") {
        return dispatch.call(this, event);
      }
      if (hadOwnDispatch) HTMLInputElement.prototype.dispatchEvent = dispatch;
      else delete HTMLInputElement.prototype.dispatchEvent;
      const field = this;
      queueMicrotask(() => {
        const transfer = new DataTransfer();
        transfer.items.add(new File([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))],
          "bench-photo.png", { type: "image/png" }));
        field.files = transfer.files;
        dispatch.call(field, new Event("change", { bubbles: true }));
      });
      return false;
    };
  }, { data: bytes.toString("base64") });
  await button("Photo Library").click();
  await text("Photo Ready").waitFor();
  await titleInput.fill(title);
  const captionInput = singleCaptionComposer ? null : page.getByRole("textbox", { name: "Photo caption", exact: true });
  if (captionInput) await captionInput.fill(caption);
  else await page.getByText("Your post is the photo and caption above.", { exact: true }).waitFor();
  await button("Category: Home").press("Enter");
  const publish = button("Publish to Feed");
  if (retryImage) {
    await publish.press("Enter");
    await text("Photo storage rejected the upload (400). No post was saved. Your draft is still here.").waitFor();
    assert.equal(await titleInput.inputValue(), title);
    if (captionInput) assert.equal(await captionInput.inputValue(), caption);
    await text("Photo Ready").waitFor();
    assert.equal(post, undefined);
  }
  // The save receipt only confirms the insert; moderation continues separately.
  const [approved] = await Promise.all([
    page.waitForResponse((response) => response.url() === origin + moderate && response.request().method() === "POST"),
    publish.press("Enter"),
  ]);
  assert.equal(approved.status(), holdApproval ? 503 : 200);
  await approved.finished();
  await text("Post saved.").waitFor();
  await button("View your post").waitFor();
  assert.equal(await titleInput.inputValue(), "");
  assert.equal(attempts, retryImage ? 2 : 1);
  assert.equal(moderationRows, 1);
  assert.equal(approvals, 1);
  return post;
}
