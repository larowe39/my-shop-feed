import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewRecognizedDevicePhoto as review, reviewRecognizedLabelReference as reference } from "../lib/localPhotoRecognition.ts";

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

const referenceScope = { ...scope, referenceRevision: 5 };
const draftPhotoUri = "file:///synthetic/original-post-photo.png";
const referenceUri = "file:///synthetic/picked-label-closeup.png";
const referenceCall = (extra) => reference({
  explicitlyRequested: true, draftPhotoUri, referenceUri,
  requested: referenceScope, current: () => referenceScope,
  readOnDevice: async () => ({}), brands, products, ...extra,
});

test("a close-up reads only the separate photo, and returns neither URI nor raw observations", async () => {
  const reads = [];
  const result = await referenceCall({
    requested: { ...referenceScope, ignoredPhoto: draftPhotoUri },
    readOnDevice: async (uri) => {
      reads.push(uri);
      return { labels: [{ text: "Irrelevant raw workshop note", confidence: 0.97 }], printedCodes: ["012345678905"] };
    },
  });
  assert.deepEqual(reads, [referenceUri]);
  assert.equal(result.state, "ready");
  assert.deepEqual(result.scope, scope);
  assert.equal(result.evidence.suggestion.brand, "Fixture Workshop");
  assert.doesNotMatch(JSON.stringify(result), /original-post-photo|picked-label-closeup|raw workshop note|012345678905/);
});

test("no consent, unsafe paths and the same normalized photo do not scan or fall back", async () => {
  let calls = 0;
  const readOnDevice = async () => { calls++ };
  for (const input of [
    { explicitlyRequested: false },
    { referenceUri: "https://example.invalid/label.png" },
    { referenceUri: draftPhotoUri },
    { referenceUri: "file:///synthetic/sub/../original-post-photo.png" },
    { requested: { ...referenceScope, referenceRevision: Infinity } },
  ]) assert.deepEqual(await referenceCall({ ...input, readOnDevice }), { state: "unavailable" });
  assert.equal(calls, 0);
});

test("replacing just the close-up invalidates a late result, even with the same post photo", async () => {
  let current = referenceScope;
  const result = await referenceCall({ current: () => current, readOnDevice: async () => {
    current = { ...current, referenceRevision: 6 };
    return { printedCodes: ["012345678905"] };
  } });
  assert.deepEqual(result, { state: "stale" });
});

test("an unrecognized close-up stays empty rather than scanning the main photo as a fallback", async () => {
  const reads = [];
  assert.deepEqual(await referenceCall({ readOnDevice: async (uri) => {
    reads.push(uri);
    return { labels: [{ text: "Unidentified print", confidence: 1 }] };
  } }), { state: "empty" });
  assert.deepEqual(reads, [referenceUri]);
});

const bottledFixture = [{
  key: "fixture-bottled", brandKey: "fixture-brand", name: "Fixture Sparkling Water", category: "food-drink",
  models: [], verifiedPrintedNames: ["Fixture Workshop Sparkling Water"],
}];
const labelLine = (text, top, left = .25, confidence = .97) => ({
  text, confidence, bounds: { left, top, right: left + .32, bottom: top + .08 },
});
const separatedFixture = [labelLine("Fixture Workshop", .2), labelLine("Sparkling Water", .30)];
const linesFrom = (labels) => async () => ({labels});

test("a selected close-up can match a verified complete name across two aligned lines", async () => {
  const closeUp = await referenceCall({ products: bottledFixture, readOnDevice: linesFrom(separatedFixture) });
  assert.equal(closeUp.evidence?.product?.key, "fixture-bottled");
  assert.doesNotMatch(JSON.stringify(closeUp), /bounds|Sparkling Water.*top|\/synthetic/);
  const full = await call({ products: bottledFixture, readOnDevice: linesFrom(separatedFixture) });
  assert.equal(full.evidence?.brand?.key, "fixture-brand");
  assert.equal(full.evidence?.product, undefined, "full-photo labels do not opt into close-up assembly");
});

test("far, weak, misaligned, malformed and catalog-unapproved close-up lines stay unconfirmed", async () => {
  for (const lower of [labelLine("Sparkling Water", .6), labelLine("Sparkling Water", .3, .65),
    labelLine("Sparkling Water", .3, .25, .86), { text: "Sparkling Water", confidence: .99,
      bounds: { left: -1, top: .30, right: .57, bottom: .38 } }]) {
    const found = await referenceCall({ products: bottledFixture, readOnDevice: linesFrom([separatedFixture[0], lower]) });
    assert.equal(found.evidence?.product, undefined);
  }
  const displayOnly = await referenceCall({ products: [{ ...bottledFixture[0], verifiedPrintedNames: [] }],
    readOnDevice: linesFrom(separatedFixture) });
  assert.equal(displayOnly.evidence?.product, undefined);
});

test("a close-up continuation never suppresses an original competing brand", async () => {
  const conflict = await referenceCall({ brands: [...brands, { key: "corvus", name: "Corvus" }], products: bottledFixture,
    readOnDevice: linesFrom([...separatedFixture, labelLine("Corvus", .60)]) });
  assert.equal(conflict.state, "empty");
});
