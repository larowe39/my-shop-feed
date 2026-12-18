import assert from "node:assert/strict";
import { test } from "node:test";
import { relatedListings } from "../lib/relatedListings.ts";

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
