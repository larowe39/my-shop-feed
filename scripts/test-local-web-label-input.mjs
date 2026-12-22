import test from "node:test";
import assert from "node:assert/strict";
import { inspectWebLabelImage, readLocalWebLabel } from "../lib/readLocalWebLabel.ts";

function imagePng(width, height) {
  const bytes = Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,0,0,0,0,0]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}
const jpeg = Uint8Array.from([255,216,255,224,0,5,0,0,0,255,192,0,11,8,1,144,1,44,1,1,17,0,255,217]);
test("inspect JPEG or PNG headers with realistic bounds and reject type mismatch before decoding", () => {
  assert.deepEqual(inspectWebLabelImage(imagePng(1024, 600), "image/png"), { width: 1024, height: 600 });
  assert.deepEqual(inspectWebLabelImage(jpeg, "image/jpeg"), { width: 300, height: 400 });
  assert.equal(inspectWebLabelImage(imagePng(8192, 1000), "image/png"), null);
  assert.equal(inspectWebLabelImage(imagePng(4096, 4096), "image/png"), null);
  assert.equal(inspectWebLabelImage(imagePng(31, 200), "image/png"), null);
  assert.equal(inspectWebLabelImage(jpeg, "image/png"), null);
  assert.equal(inspectWebLabelImage(jpeg.slice(0, 20), "image/jpeg"), null);
  const malformed = jpeg.slice();
  malformed[12] = 0;
  assert.equal(inspectWebLabelImage(malformed, "image/jpeg"), null);
});
test("no remote URL source or pre-cancelled label is ever eligible", async () => {
  const ctrl = new AbortController();
  assert.deepEqual(await readLocalWebLabel("https://example.invalid/photo.jpg", ctrl.signal), { state: "unsupported" });
  ctrl.abort();
  assert.deepEqual(await readLocalWebLabel(new Blob([jpeg], { type: "image/jpeg" }), ctrl.signal), { state: "cancelled" });
});

test("only the vetted printed phrase is offered; a competing starter brand vetoes it", async () => {
  const { localWebLabelSuggestion } = await import("../lib/localWebLabelSuggestion.ts");
  const upper = { text: "RED BULL", confidence: 0.98,
    bounds: { left: 0.22, right: 0.78, top: 0.2, bottom: 0.31 } };
  const lower = { text: "ENERGY DRINK", confidence: 0.98,
    bounds: { left: 0.19, right: 0.81, top: 0.36, bottom: 0.46 } };
  assert.deepEqual(localWebLabelSuggestion([upper, lower]), {
    brand: { id: null, slug: "red-bull", name: "Red Bull" },
    product: { id: null, key: "red-bull-energy-drink", name: "Red Bull Energy Drink", category: "food-drink", model: null },
  });
  assert.equal(localWebLabelSuggestion([upper]), null);
  assert.equal(localWebLabelSuggestion([upper, { ...lower, confidence: 0.91 }]), null);
  assert.equal(localWebLabelSuggestion([upper, lower, { text: "NIKE", confidence: 0.99 }]), null);
  assert.equal(localWebLabelSuggestion([upper, lower, ...Array(31).fill(lower)]), null);
});

test("starter model recognition requires a unique supported brand and exact code", async () => {
  const { localWebLabelSuggestion } = await import("../lib/localWebLabelSuggestion.ts");
  const labels = (...words) => words.map((text) => ({ text, confidence: 0.98 }));
  assert.equal(localWebLabelSuggestion(labels("SONY", "ILCE-7M4"))?.product.key, "sony-a7-iv");
  assert.equal(localWebLabelSuggestion(labels("CANON EOS R10"))?.product.key, "canon-eos-r10");
  assert.equal(localWebLabelSuggestion(labels("SONY", "ILCE-7M4"), "electronics")?.product.category, "electronics");
  assert.equal(localWebLabelSuggestion(labels("SONY", "ILCE-7M4"), "food-drink"), null);
  assert.equal(localWebLabelSuggestion(labels("ILCE-7M4")), null);
  assert.equal(localWebLabelSuggestion(labels("SONY", "ILCE-7M")), null);
  assert.equal(localWebLabelSuggestion(labels("SONY", "ILCE-7M4", "ILCE-7RM5")), null);
  assert.equal(localWebLabelSuggestion(labels("SONY", "ILCE-7RM5")), null);
  assert.equal(localWebLabelSuggestion(labels("SONY", "ILCE-7M4", "CANON EOS R10")), null);
  assert.equal(localWebLabelSuggestion(labels("SONY", "ILCE-7M4", "NIKON")), null);
});
