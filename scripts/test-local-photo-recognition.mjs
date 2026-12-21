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

test("a verified full printed name can identify a product without a numeric model", async () => {
  const catalog = [{
    key: "fixture-sparkling", brandKey: "fixture-brand", name: "Fixture Sparkling Water", category: "food-drink",
    models: [], verifiedPrintedNames: ["Fixture Workshop Sparkling Water"],
  }];
  const inspect = (lines, products = catalog) => call({ products, readOnDevice: async () => ({
    labels: lines.map(text => ({ text, confidence: .96 })),
  }) });
  const exact = await inspect(["Fixture Workshop Sparkling Water", "Unrelated personal note"]);
  assert.equal(exact.state, "ready");
  assert.deepEqual(exact.evidence.suggestion, {
    brand: "Fixture Workshop", model: "Fixture Sparkling Water", category: "food-drink",
  });
  assert.doesNotMatch(JSON.stringify(exact), /Unrelated personal note/);
  for (const lines of [["Fixture Workshop", "Sparkling Water"], ["Fixture Workshop"], ["Sparkling Water"],
    ["Fixture Workshop Sparkling Water Seasonal"], ["Instruction: use Fixture Workshop Sparkling Water"]]) {
    const result = await inspect(lines);
    assert.equal(result.evidence?.product, undefined);
  }
  assert.equal((await inspect(["Fixture Workshop Sparkling Water"], [
    ...catalog, { ...catalog[0], key: "fixture-sparkling-large", name: "Fixture Sparkling Water 24 oz" },
  ])).evidence?.product, undefined);
  assert.equal((await inspect(["Fixture Workshop Sparkling Water"], [
    { ...catalog[0], name: "Fixture Workshop Sparkling Water", verifiedPrintedNames: undefined },
  ])).evidence?.product, undefined, "a catalog display name alone never licenses a printed alias");
});

test("recognized printed labels continue to obey request scope and barcode conflicts", async () => {
  const catalog = [products[0], {
    key: "fixture-sparkling", brandKey: "fixture-brand", name: "Fixture Sparkling Water", category: "food-drink",
    models: [], verifiedPrintedNames: ["Fixture Workshop Sparkling Water"],
  }];
  const labels = [{ text: "Fixture Workshop Sparkling Water", confidence: .96 }];
  const ambiguous = await call({ products: catalog, readOnDevice: async () => ({ labels, printedCodes: ["012345678905"] }) });
  assert.deepEqual(ambiguous, { state: "empty" });
  let now = scope;
  const stale = await call({ products: catalog, current: () => now, readOnDevice: async () => {
    now = { ...scope, photoRevision: scope.photoRevision + 1 };
    return { labels };
  } });
  assert.deepEqual(stale, { state: "stale" });
});
