import assert from "node:assert/strict";
import test from "node:test";
import { localPhotoReviewEvidence } from "../lib/localPhotoReviewEvidence.ts";
import { applyReviewedPhotoSuggestions } from "../lib/photoSuggestionReview.ts";

const brands = [{ key: "wheel-a", name: "Red Workshop" }, { key: "wheel-b", name: "Blue Tools" }];
const products = [
  { key: "red-1", brandKey: "wheel-a", name: "Red Ratchet R94", category: "tools", models: ["R094"],
    tradeItemCodes: ["00012345678905"] },
  { key: "red-2", brandKey: "wheel-a", name: "Red Ratchet R62", category: "tools", models: ["R062"] },
  { key: "blue-1", brandKey: "wheel-b", name: "Blue Bench B12", category: "garage", models: ["B012"],
    tradeItemCodes: ["4006381333931"] },
];
const high = (text) => ({ text, confidence: .96 });
const knownCode = "012345678905";
const resolve = (lines, codes, catalog = products) => localPhotoReviewEvidence(lines, codes, brands, catalog);

test("a single padded code identifies an indexed item without leaking the code or label", () => {
  const result = resolve([high("Personal text must stay out of suggestions")], [knownCode, "00012345678905"]);
  assert.deepEqual(result.suggestion, { brand: "Red Workshop", model: "Red Ratchet R94", category: "tools" });
  assert.equal(result.product.key, "red-1");
  assert.doesNotMatch(JSON.stringify(result), /012345678905|Personal text|caption|https?:/);
});

test("unknown codes leave exact label matching available with no guessed destination or caption", () => {
  const result = resolve([high("Red Workshop"), high("R062")], ["000000000000", "9780201379624"]);
  assert.equal(result.product.key, "red-2");
  assert.deepEqual(resolve([high("Red Workshop")], ["not a code"]).suggestion, { brand: "Red Workshop" });
  assert.deepEqual(resolve([], ["not a code"]), { suggestion: {} });
});

test("competing brands, a competing same-brand model, or multiple known codes never pick a winner", () => {
  for (const result of [
    resolve([high("Blue Tools")], [knownCode]),
    resolve([high("Red Workshop"), high("Blue Tools")], [knownCode]),
    resolve([high("Red Workshop"), high("R062")], [knownCode]),
    resolve([high("Red Workshop"), high("R094"), high("R062")], [knownCode]),
    resolve([], [knownCode, "4006381333931"]),
    resolve([], [knownCode], [...products, { ...products[2], tradeItemCodes: [knownCode] }]),
  ]) assert.deepEqual(result, { suggestion: {} });
});

test("catalog-backed evidence has no effect until apply and cannot replace a draft or cross revisions", () => {
  const result = resolve([high("Red Workshop R094")], [knownCode]);
  const scope = { photoRevision: 3, accountRevision: 1, requestRevision: 2 };
  const draft = { caption: "I already wrote this.", brand: "", userEdited: ["caption"] };
  const args = { suggestion: result.suggestion, verifiedBrand: result.brand, verifiedProduct: result.product,
    requested: scope, current: scope, draft };
  const accepted = ["brand", "product", "category"];
  assert.deepEqual(applyReviewedPhotoSuggestions({ ...args, accepted: [] }), {});
  assert.deepEqual(applyReviewedPhotoSuggestions({ ...args, accepted }), {
    brand: "Red Workshop", brandKey: "wheel-a", productKey: "red-1", category: "tools",
  });
  for (const field of ["photoRevision", "accountRevision", "requestRevision"]) {
    assert.deepEqual(applyReviewedPhotoSuggestions({ ...args, current: { ...scope, [field]: scope[field] + 1 }, accepted }), {});
  }
  assert.deepEqual(applyReviewedPhotoSuggestions({ ...args, draft: { ...draft,
    brand: "Blue Tools", brandKey: "wheel-b", category: "garage", userEdited: ["brand", "category"] }, accepted }), {});
});
