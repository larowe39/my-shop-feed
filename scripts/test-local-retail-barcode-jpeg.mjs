import assert from "node:assert/strict";
import { test } from "node:test";
import { strip, synthetic, twoLabels } from "./fixtures/retail-barcode-jpeg.mjs";
import { reviewRecognizedDevicePhoto } from "../lib/localPhotoRecognition.ts";
import { scanPreparedRetailJpeg } from "../lib/localRetailBarcodeJpeg.ts";

const ean = "4006381333931";
test("does not mistake a photo with two distinct retail labels for a single product", async () => {
  for (const layout of ["side", "stack"]) {
    const result = await scanPreparedRetailJpeg(twoLabels(ean, "0012345678905", layout));
    assert.deepEqual(new Set(result.printedCodes), new Set([ean, "0012345678905"]), layout);
  }
});
test("the same printed code visible twice still represents one product number", async () => {
  assert.deepEqual(await scanPreparedRetailJpeg(twoLabels(ean, ean, "side")), { printedCodes: [ean] });
});

test("recognizes a synthetic printed retail barcode from JPEG pixels", async () => {
  assert.deepEqual(await scanPreparedRetailJpeg(synthetic(strip(ean))), { printedCodes: [ean] });
  const upc = "0012345678905";
  assert.deepEqual(await scanPreparedRetailJpeg(synthetic(strip(upc))), { printedCodes: [upc] });
});

test("a vertical barcode can be found by a single bounded quarter-turn", async () => {
  assert.deepEqual(await scanPreparedRetailJpeg(synthetic(strip(ean), true)), { printedCodes: [ean] });
});

test("decoding prepared JPEG bytes does not require a global Node Buffer", async () => {
  const bytes = synthetic(strip(ean));
  const saved = globalThis.Buffer;
  let result;
  try {
    globalThis.Buffer = undefined;
    result = await scanPreparedRetailJpeg(bytes);
  } finally {
    globalThis.Buffer = saved;
  }
  assert.deepEqual(result, { printedCodes: [ean] });
});

test("malformed, empty, oversized, invalid-check-digit and canceled input return no guess", async () => {
  const abort = new AbortController();
  abort.abort();
  assert.deepEqual(await scanPreparedRetailJpeg(synthetic(strip(ean)), abort.signal), { printedCodes: [] });
  const output = [];
  const originals = [console.log, console.warn, console.error];
  try {
    console.log = console.warn = console.error = (...args) => output.push(args);
    assert.deepEqual(await scanPreparedRetailJpeg(synthetic("0".repeat(100))), { printedCodes: [] });
    assert.deepEqual(await scanPreparedRetailJpeg(synthetic(strip(ean.slice(0, -1) + "0"))), { printedCodes: [] });
  } finally {
    [console.log, console.warn, console.error] = originals;
  }
  assert.deepEqual(output, [], "no private bytes or third-party diagnostics may go to the console");
  assert.deepEqual(await scanPreparedRetailJpeg(new Uint8Array([255, 216, 255, 0])), { printedCodes: [] });
  assert.deepEqual(await scanPreparedRetailJpeg(new Uint8Array(3 * 1024 * 1024 + 1)), { printedCodes: [] });
});

test("decoded pixels can propose a known catalog item but never auto-fill the draft", async () => {
  const scope = { photoRevision: 1, accountRevision: 1, requestRevision: 1 };
  const result = await reviewRecognizedDevicePhoto({
    explicitlyRequested: true, uri: "file:///synthetic/fixture.jpg", requested: scope, current: () => scope,
    readOnDevice: (_uri, signal) => scanPreparedRetailJpeg(synthetic(strip(ean)), signal),
    brands: [{ key: "brand", name: "Fixture Workshop" }],
    products: [{ key: "fixture-product", brandKey: "brand", name: "Fixture Work Light",
      category: "tools", models: [], tradeItemCodes: [ean] }],
  });
  assert.equal(result.state, "ready");
  assert.deepEqual(result.evidence.suggestion, { brand: "Fixture Workshop", model: "Fixture Work Light", category: "tools" });
  assert.doesNotMatch(JSON.stringify(result), new RegExp(ean + "|file:|caption|https?"));
});

test("a queued cancellation can stop a prepared scan before it reports a code", async () => {
  const bytes = synthetic(strip(ean), true);
  // Warm the lazy imports so their first-load I/O isn't what lets the queued
  // cancellation run. The scanner itself needs to give the app a turn.
  assert.deepEqual(await scanPreparedRetailJpeg(bytes), { printedCodes: [ean] });
  const controller = new AbortController();
  const cancel = setTimeout(() => controller.abort(), 0);
  try {
    assert.deepEqual(await scanPreparedRetailJpeg(bytes, controller.signal), { printedCodes: [] });
    assert.equal(controller.signal.aborted, true);
  } finally {
    clearTimeout(cancel);
  }
});
