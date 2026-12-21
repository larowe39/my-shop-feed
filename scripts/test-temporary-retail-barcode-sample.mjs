import assert from "node:assert/strict";
import { test } from "node:test";
import { scanTemporaryRetailSample as scan } from "../lib/temporaryRetailBarcodeSample.ts";

const sourceUri = "file:///chosen/original.jpg";
const cacheDirectory = "file:///device/cache/";
const candidate = (overrides = {}) => {
  const counts = { read: 0, remove: 0, analyze: 0 };
  const sample = { uri: cacheDirectory + "derived.jpg", size: 3, width: 12, height: 8,
    read: async () => { counts.read++; return new Uint8Array([1, 2, 3]); },
    remove: () => { counts.remove++; },
    ...overrides };
  return { counts, sample, analyze: async () => { counts.analyze++; return { printedCodes: ["4006381333931"] }; } };
};

test("only a fresh prepared cache sample is read or deleted, not the selected original", async () => {
  const { counts, sample, analyze } = candidate();
  assert.deepEqual(await scan({ sourceUri, cacheDirectory, makeSample: async () => sample, analyze }),
    { printedCodes: ["4006381333931"] });
  assert.deepEqual(counts, { read: 1, remove: 1, analyze: 1 });
  for (const uri of [sourceUri, "file:///chosen/%6friginal.jpg", "file:///device/cache/../outside.jpg",
    "file:///device/cache/%2foutside.jpg", "https://example.invalid/derived.jpg"]) {
    const f = candidate({ uri });
    assert.deepEqual(await scan({ sourceUri, cacheDirectory, makeSample: async () => f.sample, analyze: f.analyze }), { printedCodes: [] });
    assert.deepEqual(f.counts, { read: 0, remove: 0, analyze: 0 });
  }
});

test("a canceled or oversized owned sample is cleaned up without reading or decoding it", async () => {
  const abort = new AbortController();
  const f = candidate();
  assert.deepEqual(await scan({ sourceUri, cacheDirectory, signal: abort.signal,
    makeSample: async () => { abort.abort(); return f.sample; }, analyze: f.analyze }), { printedCodes: [] });
  assert.deepEqual(f.counts, { read: 0, remove: 1, analyze: 0 });
  const large = candidate({ size: 4 * 1024 * 1024 });
  assert.deepEqual(await scan({ sourceUri, cacheDirectory, makeSample: async () => large.sample, analyze: large.analyze }), { printedCodes: [] });
  assert.deepEqual(large.counts, { read: 0, remove: 1, analyze: 0 });
});

test("network sources are rejected before preparation and a disappearing draft cannot produce a result", async () => {
  const f = candidate();
  assert.deepEqual(await scan({ sourceUri: "https://example.invalid/image", cacheDirectory,
    makeSample: async () => { assert.fail("remote input was sent to the adapter"); }, analyze: f.analyze }), { printedCodes: [] });
  const abort = new AbortController();
  const canceled = await scan({ sourceUri, cacheDirectory, signal: abort.signal, makeSample: async () => f.sample,
    analyze: async () => { abort.abort(); return { printedCodes: ["4006381333931"] }; } });
  assert.deepEqual(canceled, { printedCodes: [] });
  assert.equal(f.counts.remove, 1);
});

test("a prepared cache sample with a different byte count is discarded and cleaned up", async () => {
  for (const bytes of [[1, 2], [1, 2, 3, 4]]) {
    const { counts, sample, analyze } = candidate();
    sample.read = async () => { counts.read++; return Uint8Array.from(bytes); };
    assert.deepEqual(await scan({ sourceUri, cacheDirectory, makeSample: async () => sample, analyze }),
      { printedCodes: [] });
    assert.deepEqual(counts, { read: 1, remove: 1, analyze: 0 });
  }
});

test("cancellation during the file read removes the prepared sample without analyzing", async () => {
  const abort = new AbortController();
  const { counts, sample, analyze } = candidate();
  sample.read = async () => { counts.read++; abort.abort(); return new Uint8Array([1, 2, 3]); };
  assert.deepEqual(await scan({ sourceUri, cacheDirectory, signal: abort.signal, makeSample: async () => sample, analyze }),
    { printedCodes: [] });
  assert.deepEqual(counts, { read: 1, remove: 1, analyze: 0 });
});
