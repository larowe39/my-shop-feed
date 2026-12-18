import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeSearchQuery, rankSearchProducts, rankSearchSellers } from "../lib/searchRanking.ts";

const products = [
  { title: "Trail Hat", brand: "Peak," },
  { title: "Trail Pack", brand: "Peak" },
  { title: "Crème Brûlée Dish", brand: "Maison Élan" },
  { title: "Mesa Déjà Lamp", brand: "Studio Pépé" },
  { title: "Case A1234", brand: "Fixture" },
];

const titles = (text) => rankSearchProducts(products, text).map((x) => x.title);

test("Latin accents match with or without marks and don't split words", () => {
  assert.equal(normalizeSearchQuery(" Crème BRU\u0302LÉE  "), "creme brulee");
  assert.deepEqual(titles("  creme brulee  "), ["Crème Brûlée Dish"]);
  assert.deepEqual(titles("ÉlAN"), ["Crème Brûlée Dish"]);
  assert.deepEqual(titles("deja"), ["Mesa Déjà Lamp"]);
});

test("one adjacent transposition, deletion, insertion or replacement recovers products", () => {
  for (const typo of ["creme brulee dsih", "trail pck", "trail paack", "trail pock"]) {
    const expected = typo.startsWith("creme") ? "Crème Brûlée Dish" : "Trail Pack";
    assert.equal(titles(typo)[0], expected, typo);
  }
  assert.deepEqual(titles("burlée"), ["Crème Brûlée Dish"]);
});

test("ordinary matches stay ahead and fuzzy ignores short words, IDs and distant edits", () => {
  assert.equal(titles("trail pack")[0], "Trail Pack");
  assert.deepEqual(titles("rel"), []);
  assert.deepEqual(titles("A1235"), []);
  assert.deepEqual(titles("brxxee"), []);
  assert.deepEqual(titles("xylophone"), []);
});


test("seller ranking folds Latin accents and drops unrelated supplied candidates", () => {
  const sellers = [
    { display_name: "Unrelated Designs", bio: null },
    { display_name: "Café Noël", bio: null },
  ];
  assert.deepEqual(rankSearchSellers(sellers, "cafe noel"), [sellers[1]]);
  assert.deepEqual(rankSearchSellers(sellers, "zzzz"), []);
});
