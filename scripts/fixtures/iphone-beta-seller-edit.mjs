import assert from "node:assert/strict";
import { fixtureTitle, productId as otherListingId } from "./iphone-beta-backend.mjs";

export const ownedEditListingId = "00000000-0000-4000-8000-000000000007";
const userId = "00000000-0000-4000-8000-000000000001";

export async function exerciseSellerEdit({ page, origin }) {
  const original = {
    id: ownedEditListingId, user_id: userId, title: "Existing Seller Fixture",
    brand: "Original Studio", price: "39.95", category: "fashion",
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
  const isProducts = (url) => url.origin === origin && url.pathname === "/rest/v1/products";

  const handleProducts = async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "GET") {
      // Delegate to the normal loopback fixture first. Only add our own listing.
      const response = await route.fetch({ maxRedirects: 0 });
      assert.equal(response.status(), 200);
      const rows = await response.json();
      const seller = url.searchParams.get("user_id");
      const id = url.searchParams.get("id");
      if ((!seller || seller === "eq." + userId) && (!id || id === "eq." + current.id)) rows.push(current);
      return route.fulfill({ response, json: rows });
    }
    assert.equal(request.method(), "PATCH");
    assert.match(request.headers().authorization, /^Bearer .+/);
    assert.equal(url.searchParams.get("id"), "eq." + ownedEditListingId);
    assert.equal(url.searchParams.get("user_id"), "eq." + userId);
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
  const heading = visible("Edit product");
  const edit = visible("Edit Product");
  const save = visible("Save changes");
  const fields = {
    title: page.getByPlaceholder("Title", { exact: true }),
    brand: page.getByPlaceholder("Brand", { exact: true }),
    category: page.getByPlaceholder("Category", { exact: true }),
    price: page.getByPlaceholder("Price (optional)", { exact: true }),
    url: page.getByPlaceholder("URL (optional)", { exact: true }),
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
    // Existing ordinary detail screen is the entry point to editing.
    const ownedPath = "/" + ownedEditListingId;
    await page.goto(origin + ownedPath);
    await visible(original.title).waitFor();
    await edit.click();
    await page.waitForURL(origin + "/edit" + ownedPath);
    await heading.waitFor();
    await assertValues(original);
    await fields.price.fill("-9");
    await fields.url.fill("https://name@fixture-store.example.invalid/item");
    await save.click();
    await visible("Enter a price like 29.99, or leave it blank.").waitFor();
    await visible("Enter an HTTP(S) store link, like brand.com/product.").waitFor();
    assert.deepEqual(counts, { attempts: 0, writes: 0 });
    for (const [key, field] of Object.entries(fields)) await field.fill(draft[key]);
    await saveAndWait(503, true);
    await visible("Couldn’t save those changes. Your edits are still here. Try again.").waitFor();
    await save.waitFor();
    await heading.waitFor();
    await assertValues(draft);
    assert.deepEqual(counts, { attempts: 1, writes: 0 });
    assert.equal(current.title, original.title);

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
    await page.unroute(isProducts, handleProducts);
  }
}
