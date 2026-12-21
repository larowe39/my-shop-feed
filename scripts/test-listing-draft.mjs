import assert from "node:assert/strict";
import { test } from "node:test";
import { getListingPhotoFormat, listingInsertLostCatalogTag, listingInsertWasRejected, listingPhotoPermissionRecovery, ownsListing, prepareListingDraft, prepareListingFields, prepareListingEdit } from "../lib/listingDraft.ts";

const draft = {
  hasPhoto: true, title: "  Wood Desk Lamp  ", brand: "  Example Brand   ",
  selectedCategory: "other", customCategory: " Lighting ", price: "$1,299.50", url: " shop.example/item ",
};

test("normalizes the data sent by a completed seller draft", () => {
  assert.deepEqual(prepareListingDraft(draft), { errors: {}, listing: {
    title: "Wood Desk Lamp", brand: "Example Brand", category: "lighting",
    price: "1299.50", url: "https://shop.example/item",
  } });
  const optional = prepareListingDraft({ ...draft, price: " ", url: "" }).listing;
  assert.equal(optional.price, null);
  assert.equal(optional.url, null);
});

test("photo posts do not invent brands and existing brands can be removed", () => {
  const post = prepareListingDraft({ ...draft, brand: " ", price: "", url: "" });
  assert.deepEqual(post.errors, {});
  assert.equal(post.listing.brand, "");
  assert.equal(post.listing.price, null);
  assert.equal(post.listing.url, null);
  const existing = { title: "Handmade Tool Rack", brand: "Example Maker", category: "other", price: "", url: "" };
  assert.deepEqual(prepareListingEdit(existing, { ...existing, brand: " " }), { errors: {}, patch: { brand: "" } });
  assert.deepEqual(prepareListingEdit({ ...existing, brand: "" }, existing), { errors: {}, patch: { brand: "Example Maker" } });
});

test("rejects incomplete drafts and does not turn malformed prices into different prices", () => {
  const missing = prepareListingDraft({ ...draft, hasPhoto: false, title: "A", brand: "", customCategory: "" });
  assert.deepEqual(Object.keys(missing.errors), ["image", "title", "category"]);
  for (const price of ["-5", "2..5", "2.999", "12,3", "ten 20", "  $ ", "3e5"]) {
    assert.ok(prepareListingDraft({ ...draft, price }).errors.price, price);
  }
  for (const price of ["0", "3", "3.5", "3.50", "$49.00", "1,000", "10,000.50"]) {
    assert.equal(prepareListingDraft({ ...draft, price }).errors.price, undefined, price);
  }
});

test("seller URLs match the shared external-store validation", () => {
  for (const url of ["https://alice@shop.example/item", "javascript:alert(0)", "ftp://shop.example/item", "shop.example/ 123", " https://localhost/"]) {
    assert.ok(prepareListingDraft({ ...draft, url }).errors.url, url);
  }
  assert.equal(prepareListingDraft({ ...draft, url: "https://shop.example/item?a=1" }).listing.url,
    "https://shop.example/item?a=1");
});

test("detects Expo browser data URI, iOS asset metadata, and rejects unsupported file formats", () => {
  assert.deepEqual(getListingPhotoFormat({ uri: "data:image/png;base64,AAAA", fileName: "something.jpg" }),
    { contentType: "image/png", extension: "png" });
  assert.deepEqual(getListingPhotoFormat({ uri: "blob:https://local/asset", mimeType: "image/webp" }),
    { contentType: "image/webp", extension: "webp" });
  assert.deepEqual(getListingPhotoFormat({ uri: "file:///tmp/capture.HEIC?x=1" }),
    { contentType: "image/heic", extension: "heic" });
  assert.deepEqual(getListingPhotoFormat({ uri: "file:///tmp/capture" }, "application/octet-stream"),
    { contentType: "image/jpeg", extension: "jpg" });
  assert.equal(getListingPhotoFormat({ uri: "file:///tmp/payload.svg" }), null);
  assert.equal(getListingPhotoFormat({ uri: "file:///tmp/foo" }, "text/html"), null);
});

test("only explicit database rejection is eligible for a straightforward retry", () => {
  for (const code of ["42501", "23514", "22023"]) assert.ok(listingInsertWasRejected({ code }));
  for (const error of [null, new Error("Network down"), { code: "PGRST003" }, { code: "50000" }, { code: 403 }]) {
    assert.equal(listingInsertWasRejected(error), false);
  }
});

test("the details editor requires a real owner and does not require a replacement photo", () => {
  assert.equal(ownsListing("owner", "owner"), true);
  assert.equal(ownsListing("owner", "somebody-else"), false);
  assert.equal(ownsListing("owner", undefined), false);
  assert.equal(ownsListing(null, undefined), false);
  assert.equal(ownsListing("", ""), false);
  const edited = prepareListingFields({
    title: " Desk lamp ", brand: " Studio ", category: " HOME ", url: "shop.example/lamp", price: "",
  });
  assert.deepEqual(edited.listing, {
    title: "Desk lamp", brand: "Studio", category: "home", url: "https://shop.example/lamp", price: null,
  });
});

test("listing edits send only changed normalized fields", () => {
  const starting = { title: "Original Item", brand: "Maker", category: "fashion",
    price: "19.99", url: "https://fixture-store.example.invalid/product" };
  assert.deepEqual(prepareListingEdit(starting, { ...starting, title: " New Item " }).patch, { title: "New Item" });
  assert.deepEqual(prepareListingEdit(starting, { ...starting, price: " ", url: "" }).patch, { price: null, url: null });
  assert.deepEqual(prepareListingEdit(starting, { ...starting,
    title: " Original Item ", brand: " Maker ", category: " Fashion ", price: "$19.99",
    url: "fixture-store.example.invalid/product",
  }).patch, {});
  assert.equal(prepareListingEdit(starting, { ...starting, price: "-1" }).patch, null);
});

test("editing one field preserves invalid legacy values in other fields", () => {
  const original = { title: "Old title", brand: "Studio", category: "fashion",
    price: "Contact seller", url: "mailto:studio@example.invalid" };
  assert.equal(prepareListingFields(original).listing, null);
  assert.deepEqual(prepareListingEdit(original, { ...original, title: "New title" }),
    { errors: {}, patch: { title: "New title" } });
  assert.deepEqual(prepareListingEdit(original, { ...original, price: " " }).patch, { price: null });
  assert.deepEqual(prepareListingEdit(original, { ...original, url: "" }).patch, { url: null });
  const invalidChange = prepareListingEdit(original, { ...original, title: "New title", price: "-25" });
  assert.equal(invalidChange.patch, null);
  assert.deepEqual(Object.keys(invalidChange.errors), ["price"]);
});


test("photo permission recovery offers Settings only when the device cannot prompt again", () => {
  const camera = listingPhotoPermissionRecovery("camera", true, false);
  assert.equal(camera.offerSettings, false);
  assert.match(camera.text, /try again/);
  assert.match(camera.text, /use the photo library/);
  const library = listingPhotoPermissionRecovery("library", false, false);
  assert.equal(library.offerSettings, true);
  assert.match(library.text, /open this app’s settings/);
  assert.match(library.text, /use the camera/);
  const replacement = listingPhotoPermissionRecovery("library", false, true);
  assert.equal(replacement.offerSettings, true);
  assert.match(replacement.text, /current photo was kept/);
  assert.doesNotMatch(replacement.text, /use the camera/);
});

test("equivalent dollar amounts are formatting-only, without losing precise changes", () => {
  const existing = { title: "Fixture desk lamp", brand: "Fixture", category: "home", url: "", price: "39.90" };
  const equivalent = { ...existing, price: " $00039.9 " };
  assert.deepEqual(prepareListingEdit(existing, equivalent), { errors: {}, patch: {} });
  assert.deepEqual(prepareListingEdit(existing, { ...equivalent, title: "Fixture floor lamp" }).patch,
    { title: "Fixture floor lamp" });
  assert.deepEqual(prepareListingEdit(existing, { ...existing, price: "39.91" }).patch, { price: "39.91" });
  assert.deepEqual(prepareListingEdit({ ...existing, price: "0.00" }, { ...existing, price: "00" }).patch, {});
  assert.deepEqual(prepareListingEdit({ ...existing, price: "9007199254740992.00" },
    { ...existing, price: "9007199254740993.00" }).patch, { price: "9007199254740993.00" });
});

test("optional captions preserve creator context as plain text and edits can clear it", () => {
  const withCaption = prepareListingDraft({ ...draft, caption: "  Lights the vise.\r\nLooks like <b>text</b>.  " });
  assert.equal(withCaption.listing.caption, "Lights the vise.\nLooks like <b>text</b>.");
  assert.equal("caption" in prepareListingDraft({ ...draft, caption: "   " }).listing, false);
  assert.match(prepareListingDraft({ ...draft, caption: "x".repeat(281) }).errors.caption, /280/);
  const current = { title: "Fixture workbench", brand: "", category: "home", price: "", url: "", caption: "First caption" };
  assert.deepEqual(prepareListingEdit(current, { ...current, caption: "" }).patch, { caption: null });
  assert.deepEqual(prepareListingEdit(current, { ...current, caption: "  First caption  " }).patch, {});
  const error = prepareListingEdit(current, { ...current, caption: "x".repeat(281) });
  assert.equal(error.patch, null);
  assert.match(error.errors.caption, /280/);
});

test("photo-led Edit validates its primary caption without touching a separate story", () => {
  const original = { title: "Current photo caption", caption: "Earlier photo story", brand: "Studio",
    price: "29", category: "home", url: "https://example.invalid/item" };
  const photoLed = { photoCaptionPrimary: true };
  assert.deepEqual(prepareListingEdit(original, { ...original, title: "  New photo caption  " }, photoLed).patch,
    { title: "New photo caption" });
  assert.equal(prepareListingEdit(original, { ...original, title: " " }, photoLed).errors.title,
    "Add a caption for your photo.");
  assert.equal(prepareListingEdit(original, { ...original, title: "x".repeat(281) }, photoLed).patch, null);
  assert.equal(prepareListingEdit(original, { ...original, title: " " }).errors.title, "Post title is required.");
  assert.deepEqual(prepareListingEdit({ ...original, title: "x".repeat(281) },
    { ...original, title: "x".repeat(281), brand: "Another studio" }, photoLed).patch, { brand: "Another studio" });
});

test("the photo editor lets a creator remove a category without rewriting unrelated values", () => {
  const current = { title: "My walnut stand", brand: "", category: "home", price: "Not listed", url: "" };
  const mode = { photoCaptionPrimary: true, photoCategoryOptional: true };
  assert.deepEqual(prepareListingEdit(current, { ...current, category: " " }, mode),
    { errors: {}, patch: { category: "uncategorized" } });
  assert.deepEqual(prepareListingEdit({ ...current, category: "" }, { ...current, category: "uncategorized" }, mode),
    { errors: {}, patch: {} });
  assert.deepEqual(prepareListingEdit({ ...current, category: "" }, { ...current, category: "", title: "New caption" }, mode),
    { errors: {}, patch: { title: "New caption" } });
  assert.equal(prepareListingEdit(current, { ...current, category: "" }).errors.category,
    "Please choose or specify a category.");
});

test("only a known optional catalog constraint identifies a tag that can be removed", () => {
  for (const name of ["products_catalog_product_id_fkey", "products_catalog_variant_id_fkey"]) {
    const e = { code: "23503", message: `insert or update on table "products" violates foreign key constraint "${name}"` };
    assert.equal(listingInsertLostCatalogTag(e), true);
    assert.equal(listingInsertLostCatalogTag({ code: "23503", constraint: name }), true);
    assert.equal(listingInsertLostCatalogTag({ ...e, code: "PGRST003" }), false);
  }
  assert.equal(listingInsertLostCatalogTag({ code: "23503", constraint: "products_user_id_fkey" }), false);
  assert.equal(listingInsertLostCatalogTag({ code: "23503", message: "An unexpected reference failed" }), false);
  assert.equal(listingInsertLostCatalogTag(null), false);
});
