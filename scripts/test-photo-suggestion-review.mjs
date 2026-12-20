import assert from "node:assert/strict";
import test from "node:test";
import { applyReviewedPhotoSuggestions, readPhotoSuggestion } from "../lib/photoSuggestionReview.ts";

const scope = { photoRevision: 1, accountRevision: 5, requestRevision: 13 };
const suggestion = { caption: "A blue sneaker", brand: "Fixture Brand", model: "Blue Runner", category: "shoes" };
const draft = { caption: "", brand: "", userEdited: [] };
const verifiedBrand = { key: "fixture-brand", name: "Fixture Brand", matchedBrand: "Fixture Brand" };
const verifiedProduct = { key: "known-sneaker", brandKey: "fixture-brand", category: "shoes", matchedModel: "Blue Runner" };
const context = { suggestion, requested: scope, current: scope, draft, verifiedBrand, verifiedProduct };

test("only bounded reviewable fields survive; model without brand and fabricated IDs/URLs are discarded", () => {
  assert.deepEqual(readPhotoSuggestion({ ...suggestion, caption: "  A\u0000 blue\n sneaker ",
    productKey: "invented", affiliateUrl: "https://example.test", category: "made-up" }, ["shoes"]),
  { caption: "A blue sneaker", brand: "Fixture Brand", model: "Blue Runner" });
  assert.deepEqual(readPhotoSuggestion({ caption: "See https://example.test", model: "Blue Runner", brand: "x".repeat(81) }, ["shoes"]), {});
});

test("no selection, a changed photo, a changed user, or a superseded request never writes to the draft", () => {
  assert.deepEqual(applyReviewedPhotoSuggestions({ ...context, accepted: [] }), {});
  for (const key of Object.keys(scope)) {
    assert.deepEqual(applyReviewedPhotoSuggestions({ ...context, current: { ...scope, [key]: -1 },
      accepted: ["caption", "brand", "product", "category"] }), {});
  }
});

test("applying reviewed suggestions only fills blank untouched fields", () => {
  const accepted = ["caption", "brand", "product", "category"];
  assert.deepEqual(applyReviewedPhotoSuggestions({ ...context, accepted }),
    { caption: "A blue sneaker", brand: "Fixture Brand", brandKey: "fixture-brand", productKey: "known-sneaker", category: "shoes" });
  assert.deepEqual(applyReviewedPhotoSuggestions({ ...context, accepted,
    draft: { caption: "My own words", brand: "", userEdited: ["brand", "category"] } }), {});
  assert.deepEqual(applyReviewedPhotoSuggestions({ ...context, accepted,
    draft: { caption: "", brand: "Other Brand", brandKey: "other", category: "fashion", userEdited: ["caption"] } }), {});
});

test("unverified models stay out of the draft even if the reviewer accepts the text suggestion", () => {
  for (const match of [undefined, { ...verifiedProduct, brandKey: "other" }, { ...verifiedProduct, matchedModel: "Other Runner" }]) {
    assert.deepEqual(applyReviewedPhotoSuggestions({ ...context, verifiedProduct: match, accepted: ["brand", "product", "category"] }),
      { brand: "Fixture Brand", brandKey: "fixture-brand", category: "shoes" });
  }
});
