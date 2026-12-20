import assert from "node:assert/strict";
import { test } from "node:test";
import { STAGING_LISTING_PHOTO_ORIGIN } from "../lib/stagingListingPhotos.ts";
import { approvedCollectionCaptionText, approvedCollectionCaptionWords, collectionCaptionContainsWords, normalizeSearchQuery, prepareProductSearch, prepareProductSearchGroups, rankSearchProducts, rankSearchSellers, searchPhotoCaptionExcerpt } from "../lib/searchRanking.ts";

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


test("preparing a visible snapshot keeps ordering, accents, and typo handling across queries", () => {
  const indexed = prepareProductSearch(products);
  const expected = new Map([
    ["", []],
    ["  creme brulee  ", ["Crème Brûlée Dish"]],
    ["trail pack", ["Trail Pack", "Trail Hat"]],
    ["Élan", ["Crème Brûlée Dish"]],
    ["burlée", ["Crème Brûlée Dish"]],
    ["A1235", []],
  ]);
  for (const [query, expectedTitles] of expected) {
    assert.deepEqual(indexed(query).map((x) => x.title), expectedTitles);
  }
  const otherSnapshot = prepareProductSearch(products.filter((x) => x.title !== "Crème Brûlée Dish"));
  assert.deepEqual(otherSnapshot("creme brulee"), []);
  assert.equal(indexed("creme brulee")[0], products[2]);
});

test("separates complete and typo-recovered results from partial matches", () => {
  const groups = prepareProductSearchGroups(products);
  const titlesOf = (rows) => rows.map((row) => row.title);
  assert.deepEqual(titlesOf(groups("trail pack").matches), ["Trail Pack"]);
  assert.deepEqual(titlesOf(groups("trail pack").partialMatches), ["Trail Hat"]);
  assert.deepEqual(titlesOf(groups("trail pck").matches), ["Trail Pack"]);
  assert.deepEqual(titlesOf(groups("trail pck").partialMatches), ["Trail Hat"]);
  assert.deepEqual(titlesOf(groups("trail spaceflight").matches), ["Trail Hat", "Trail Pack"]);
  assert.deepEqual(groups("trail spaceflight").partialMatches, []);
  assert.deepEqual(groups("xylophone"), { ranked: [], matches: [], partialMatches: [] });
});

test("opt-in photo search uses only whole words from approved visible photo captions, below title matches", () => {
  const base = { image_url: "https://fixture.example.invalid/photo.png", brand: "", category: "home",
    moderation: { status: "approved" }, caption: "Better light beside the vise at an empty workbench" };
  const photo = { ...base, title: "Workshop Lamp" };
  const exact = { ...base, title: "Workbench", caption: null };
  const covered = { ...base, title: "Covered Story", moderation: { status: "approved", is_blurred: true } };
  const hidden = { ...base, title: "Hidden Story", moderation: { status: "approved", is_hidden: true } };
  const pending = { ...base, title: "Pending Story", moderation: { status: "pending" } };
  const unknown = { ...base, title: "Unconfirmed Story", moderation: null };
  const imageless = { ...base, title: "No Photo", image_url: null };
  const privatePhoto = { ...base, title: "Owner-only Photo",
    image_url: STAGING_LISTING_PHOTO_ORIGIN + "/storage/v1/object/public/product-images/synthetic/fixture.png" };
  const photos = [photo, covered, hidden, pending, unknown, imageless, privatePhoto, exact];
  assert.deepEqual(prepareProductSearchGroups(photos)("vise").ranked, []);
  const search = prepareProductSearchGroups(photos, { includeApprovedCaptions: true });
  assert.deepEqual(search("vise").matches, [photo]);
  assert.deepEqual(search("lamp vise").matches, [photo]);
  assert.deepEqual(search("workbench").matches, [exact, photo]);
  assert.deepEqual(search("vies").ranked, [], "caption-only words do not contribute fuzzy matching");
  assert.deepEqual(search("vis").ranked, [], "caption words are not arbitrary fragments");
});

test("a caption-only match has a bounded, accent-aware public excerpt that contains the matching word", () => {
  const photo = { title: "Task light", brand: "", image_url: "https://photo.example.invalid/workbench.png",
    caption: ("Light over the table, a close view of the work. ").repeat(3) + "The établi is steadier now. " + "Old tools. ".repeat(8),
    moderation: { status: "approved" } };
  const excerpt = searchPhotoCaptionExcerpt(photo, "ETABLI");
  assert.match(excerpt, /^….*établi/);
  assert.ok(excerpt.length <= 112);
  assert.equal(searchPhotoCaptionExcerpt(photo, "eta"), null);
  assert.equal(searchPhotoCaptionExcerpt(photo, "task"), null);
  assert.equal(searchPhotoCaptionExcerpt({ ...photo, moderation: { status: "approved", is_hidden: true } }, "etabli"), null);
  assert.equal(searchPhotoCaptionExcerpt({ ...photo, moderation: { status: "pending" } }, "etabli"), null);
  assert.equal(searchPhotoCaptionExcerpt({ ...photo, image_url: null }, "etabli"), null);
  assert.equal(searchPhotoCaptionExcerpt({ ...photo, caption: "An établi.\nBy the window." }, "etabli"), "An établi. By the window.");
  const longWord = "workholding".repeat(5);
  assert.match(searchPhotoCaptionExcerpt({ ...photo, caption: "A fixture with a preview: " + longWord + " ended early." }, longWord),
    /workholdingworkholdingworkholdingworkholdingworkholding/);

});


test("unbranded photo titles rank without introducing a literal missing-brand token", () => {
  const item = { title: "Brass Workbench Lamp", brand: null, category: "home" };
  const realBrand = { title: "Travel Backpack", brand: "Surface Studio", category: "bags" };
  const index = prepareProductSearch([item, realBrand]);
  assert.equal(normalizeSearchQuery(null), "");
  assert.deepEqual(index("workbench lamp"), [item]);
  assert.deepEqual(index("surface studio"), [realBrand]);
  assert.deepEqual(index("null"), []);
});


test("collection captions are normalized only when the feature and public photo are approved", () => {
  const visible = { image_url: "https://photos.example.invalid/linen.png", caption: "  Línèn\n corner ", moderation: { status: "approved" } };
  assert.equal(approvedCollectionCaptionText(visible, true), "linen corner");
  assert.equal(approvedCollectionCaptionText(visible, false), "");
  for (const product of [
    { ...visible, moderation: { status: "pending" } },
    { ...visible, moderation: { status: "approved", is_blurred: true } },
    { ...visible, moderation: { status: "approved", is_hidden: true } },
    { ...visible, image_url: null },
    { ...visible, image_url: STAGING_LISTING_PHOTO_ORIGIN + "/storage/v1/object/public/product-images/example/photo.jpg" },
  ]) assert.equal(approvedCollectionCaptionText(product, true), "");
});

test("collection captions match the same whole words that can explain the result", () => {
  const photo = { image_url: "https://photos.example.invalid/linen.png",
    caption: "A linen wall near the café table, by a small workbench.", moderation: { status: "approved" } };
  const index = approvedCollectionCaptionWords(photo, true);
  for (const query of ["café TABLE", "cafe linen", "workbench", "a linen"]) {
    const normalized = normalizeSearchQuery(query);
    assert.equal(collectionCaptionContainsWords(index, normalized.split(" ")), true, query);
    assert.ok(searchPhotoCaptionExcerpt(photo, normalized), query);
  }
  for (const query of ["lin", "bench", "caf", "cafe misspelled", "cf", "a"]) {
    assert.equal(collectionCaptionContainsWords(index, query.split(" ")), false, query);
  }
  assert.equal(collectionCaptionContainsWords(approvedCollectionCaptionWords(photo, false), ["linen"]), false);
  assert.equal(collectionCaptionContainsWords(approvedCollectionCaptionWords({
    ...photo, moderation: { status: "approved", is_blurred: true },
  }, true), ["linen"]), false);
});
