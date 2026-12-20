import assert from "node:assert/strict";
import { test } from "node:test";
import { relatedListings, relatedPhotoPreview, relatedPhotoStory } from "../lib/relatedListings.ts";

const product = (id, title, category, brand = "", extra = {}) => ({ id, title, category, brand, ...extra });

test("exact categories beat shared departments and brand-only results; no filler", () => {
  const pack = product("pack", "Café Day Pack", "Bags", "Café Works");
  const brand = product("brand", "Ceramic Mug", "Home", "Cafe Works");
  const department = product("department", "Tool Belt", "Belts");
  const category = product("category", "Travel Pack", "bags");
  const unrelated = product("unrelated", "Cafe Day Pack", "Electronics");
  assert.deepEqual(relatedListings(pack, [unrelated, brand, department, pack, category]), [category, department, brand]);
});

test("excludes hidden, blurred and duplicate catalog listings, and caps the list at three", () => {
  const pack = product("pack", "Day Pack", "Bags", "", { catalog_product_id: "sku-anchor" });
  const a = product("a", "First Bag", "Bags", "", { catalog_product_id: "sku-a" });
  const duplicate = { ...a, id: "a2" };
  const anchorDuplicate = { ...pack, id: "pack2" };
  const b = product("b", "Second Bag", "Bags");
  const c = product("c", "Third Bag", "Bags");
  const d = product("d", "Fourth Bag", "Bags");
  assert.deepEqual(relatedListings(pack, [
    anchorDuplicate, { ...b, id: "hidden", moderation: { is_hidden: true } },
    { ...c, id: "blurred", moderation: { is_blurred: true } },
    { ...a, id: "legacy-blurred", moderation: { status: "blurred" } }, a, duplicate, b, c, d,
  ]), [a, b, c]);
  assert.deepEqual(relatedListings({ ...pack, moderation: { is_blurred: true } }, [a]), []);
  assert.deepEqual(relatedListings(product("no-category", "Other Bag", null), [b]), []);
});

test("keeps the highest-ranked repost and does not confuse storefronts or variants", () => {
  const anchor = product("anchor", "Canvas Trail Pack", "Bags", "Studio",
    { url: "https://store.example/packs?color=olive#gallery" });
  const repost = { ...anchor, id: "repost", title: "canvas trail pack", url:
    "store.example/packs?utm_source=fixture&color=olive#gallery" };
  assert.deepEqual(relatedListings(anchor, [repost]), []);
  const otherTitle = { ...anchor, id: "bottle", title: "Steel Bottle" };
  const variant = { ...anchor, id: "variant", url: "store.example/packs?color=cream#gallery" };
  const weaker = product("weak", "Canvas Accessory", "Belts", "Studio",
    { url: "store.example/accessories?utm_campaign=fixture" });
  const better = { ...weaker, id: "better", category: "Bags", url: "https://store.example/accessories" };
  assert.deepEqual(relatedListings(anchor, [repost, weaker, otherTitle, variant, better]), [variant, better, otherTitle]);
  assert.deepEqual(relatedListings(anchor, [weaker, better]), [better]);
  assert.deepEqual(relatedListings(anchor, [{ ...repost, id: "other-screen", url: "store.example/packs?color=olive#variant" }]).map((item) => item.id),
    ["other-screen"]);
  assert.match(weaker.url, /utm_campaign/, "ranking must not alter buyer-facing links");
  const a = { ...weaker, url: null };
  const b = { ...a, id: "no-link" };
  assert.deepEqual(relatedListings(anchor, [a, b]), [a, b]);
});


test("missing brands never create recommendations across unrelated categories", () => {
  const anchor = product("anchor", "Brass Workbench Lamp", "home", null);
  const unrelated = product("day-pack", "Canvas Day Pack", "Bags", null);
  const compatible = product("wall-lamp", "Brass Wall Lamp", "home", "");
  assert.deepEqual(relatedListings(anchor, [unrelated, compatible]), [compatible]);
});


test("related rows preview public photos but do not fetch withheld media or invent thumbnails", () => {
  const publicPhoto = { image_url: "https://photos.example.invalid/workbench.png", moderation: { status: "approved" } };
  assert.equal(relatedPhotoPreview(publicPhoto), publicPhoto.image_url);
  assert.equal(relatedPhotoPreview({ ...publicPhoto, moderation: null }), publicPhoto.image_url);
  for (const moderation of [{ status: "pending" }, { status: "failed" }, { is_blurred: true }, { status: "hidden" }]) {
    assert.equal(relatedPhotoPreview({ ...publicPhoto, moderation }), null);
  }
  for (const image_url of [
    null, "", "file:///private/sample.png", "http://photos.example.invalid/workbench.png",
    "https://name@photos.example.invalid/workbench.png",
    "https://vmyxehlsuxkgfebbbzmv.supabase.co/storage/v1/object/public/product-images/synthetic/synthetic.png",
  ]) assert.equal(relatedPhotoPreview({ ...publicPhoto, image_url }), null);
});

test("short related stories are opt-in and cannot reveal pending or unavailable photo captions", () => {
  const post = { image_url: "https://photos.example.invalid/wood.jpg", caption: " A note\nabout the shelf. ", moderation: { status: "approved" } };
  assert.equal(relatedPhotoStory(post, true), "A note about the shelf.");
  assert.equal(relatedPhotoStory(post, false), null);
  assert.equal(relatedPhotoStory({ ...post, image_url: null }, true), null);
  assert.equal(relatedPhotoStory({ ...post, moderation: { status: "pending" } }, true), null);
  assert.equal(relatedPhotoStory({ ...post, moderation: { status: "approved", is_blurred: true } }, true), null);
  assert.equal(relatedPhotoStory({ ...post, moderation: { status: "approved", is_hidden: true } }, true), null);
  assert.equal(relatedPhotoStory({ ...post, image_url: "https://vmyxehlsuxkgfebbbzmv.supabase.co/storage/v1/object/public/product-images/example/photo.jpg" }, true), null);
  const shortened = relatedPhotoStory({ ...post, caption: "🪵 ".repeat(200) }, true);
  assert.ok(shortened.endsWith("…") && Array.from(shortened).length <= 104);
});
