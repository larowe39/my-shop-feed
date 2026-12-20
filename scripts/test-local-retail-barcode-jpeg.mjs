import assert from "node:assert/strict";
import { test } from "node:test";
import jpeg from "jpeg-js";
import { reviewRecognizedDevicePhoto } from "../lib/localPhotoRecognition.ts";
import { scanPreparedRetailJpeg } from "../lib/localRetailBarcodeJpeg.ts";

const ean = "4006381333931";
const left = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const parity = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
const invert = (l) => l.replace(/[01]/g, (ch) => ch === "0" ? "1" : "0");
const strip = (digits) => {
  const code = [...digits].map(Number);
  const leftBits = code.slice(1, 7).map((digit, index) => parity[code[0]][index] === "L"
    ? left[digit] : [...invert(left[digit])].reverse().join("")).join("");
  return "0".repeat(12) + "101" + leftBits + "01010" +
    code.slice(7).map((digit) => invert(left[digit])).join("") + "101" + "0".repeat(12);
};
function synthetic(bits, turn = false) {
  const width = bits.length * 4;
  const height = 128;
  const pixels = Buffer.alloc(width * height * 4, 255);
  for (let y = 16; y < 110; y++) for (let x = 0; x < width; x++) {
    if (bits[x >> 2] !== "1") continue;
    const index = (y * width + x) * 4;
    pixels.fill(0, index, index + 3);
  }
  if (turn) {
    const rotated = Buffer.alloc(pixels.length);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      pixels.copy(rotated, (x * height + (height - 1 - y)) * 4, from, from + 4);
    }
    return new Uint8Array(jpeg.encode({ width: height, height: width, data: rotated }, 95).data);
  }
  return new Uint8Array(jpeg.encode({ width, height, data: pixels }, 95).data);
}

function twoLabels(first, second, layout) {
  const w = 480;
  const h = 128;
  const width = layout === "side" ? w * 2 : w;
  const height = layout === "stack" ? h * 2 : h;
  const data = Buffer.alloc(width * height * 4, 255);
  for (const [n, code] of [first, second].entries()) {
    const bits = strip(code);
    const x0 = layout === "side" ? n * w : 0;
    const y0 = layout === "stack" ? n * h : 0;
    for (let y = y0 + 16; y < y0 + 110; y++) {
      for (let x = 0; x < w; x++) {
        if (bits[x >> 2] !== "1") continue;
        const i = (y * width + x + x0) * 4;
        data.fill(0, i, i + 3);
      }
    }
  }
  return new Uint8Array(jpeg.encode({ width, height, data }, 95).data);
}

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
