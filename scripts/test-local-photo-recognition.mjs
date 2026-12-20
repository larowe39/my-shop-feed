import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewRecognizedDevicePhoto as review } from "../lib/localPhotoRecognition.ts";

const scope = { photoRevision: 1, accountRevision: 2, requestRevision: 3 };
const brands = [{ key: "fixture-brand", name: "Fixture Workshop" }];
const products = [{
  key: "fixture-product", brandKey: "fixture-brand", name: "Fixture Ratchet R94", category: "tools",
  models: ["R094"], tradeItemCodes: ["00012345678905"],
}];
const call = (extra) => review({ explicitlyRequested: true, uri: "file:///synthetic/photo.png",
  requested: scope, current: () => scope, readOnDevice: async () => ({}), brands, products, ...extra });

test("requires deliberate permission and refuses remote paths before calling any adapter", async () => {
  let reads = 0;
  const readOnDevice = async () => { reads++; return {}; };
  assert.deepEqual(await call({ explicitlyRequested: false, readOnDevice }), { state: "unavailable" });
  for (const uri of ["https://example.invalid/fixture.png", "file://example.invalid/img.png",
    "file:relative.png", "blob:https://example.invalid/captured", "content://user@example.invalid/camera",
    "content://fixture.camera/image?network=yes"]) {
    assert.deepEqual(await call({ uri, readOnDevice }), { state: "unavailable" });
  }
  assert.equal(reads, 0);
});

test("returns only reviewed catalog candidates; raw adapter fields and unknown codes stay out", async () => {
  const result = await call({ uri: "content://fixture.camera/local/photo", readOnDevice: async (uri, signal) => {
    assert.equal(uri, "content://fixture.camera/local/photo");
    assert.equal(signal.aborted, false);
    return { labels: [{ text: "Personal fixture caption kept private", confidence: 0.99 }, null,
      { text: 123, confidence: 0.99 }], printedCodes: [null, "012345678905"],
      caption: "Never surface this", url: "https://example.invalid", model: "fabricated" };
  } });
  assert.equal(result.state, "ready");
  assert.deepEqual(result.evidence.suggestion, { brand: "Fixture Workshop", model: "Fixture Ratchet R94", category: "tools" });
  assert.doesNotMatch(JSON.stringify(result), /Personal fixture|Never surface|012345678905|raw adapter|https/);
  assert.deepEqual(await call({ readOnDevice: async () => ({ printedCodes: ["9780201379624"] }) }), { state: "empty" });
});

test("a superseded request or different photo/account cannot produce a ready review", async () => {
  for (const key of ["photoRevision", "accountRevision", "requestRevision"]) {
    let now = scope;
    const result = await call({ current: () => now, readOnDevice: async () => {
      now = { ...scope, [key]: scope[key] + 1 };
      return { printedCodes: ["012345678905"] };
    } });
    assert.deepEqual(result, { state: "stale" });
  }
  const stopped = new AbortController();
  let observed;
  const pending = call({ lifecycle: stopped.signal, readOnDevice: (_uri, signal) => {
    observed = signal;
    return new Promise(() => {});
  } });
  await Promise.resolve();
  stopped.abort();
  assert.deepEqual(await pending, { state: "stale" });
  assert.equal(observed.aborted, true);
});

test("time limits and adapter errors do not return a photo path, error contents or a false result", async () => {
  let observed;
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  assert.deepEqual(await call({ deadlineMs: 15, readOnDevice: (_uri, signal) => {
    observed = signal;
    return pending;
  } }), { state: "unavailable" });
  assert.equal(observed.aborted, true);
  finish({ printedCodes: ["012345678905"] });
  assert.deepEqual(await call({ readOnDevice: async () => { throw new Error("A private fixture path"); } }), { state: "unavailable" });
});
