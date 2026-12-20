import assert from "node:assert/strict";
import { test } from "node:test";
import { photoStorageStatus, photoUploadBody, photoUploadNextStep, PhotoUploadTransferError, preferNativePhotoFile } from "../lib/photoUploadTransport.ts";

test("native picked-file byte reads do not try to fetch the local iPhone or Android URI", () => {
  assert.equal(preferNativePhotoFile("ios", "file:///fixture/photo.jpg"), true);
  assert.equal(preferNativePhotoFile("android", "content://fixture/photo"), true);
  assert.equal(preferNativePhotoFile("web", "blob:https://example.invalid/photo"), false);
  assert.equal(preferNativePhotoFile("ios", "https://example.invalid/photo"), false);
});

test("Storage receives an ArrayBuffer containing only the requested bytes", () => {
  const photo = Uint8Array.of(0, 1, 2, 3, 4);
  assert.equal(photoUploadBody(photo), photo.buffer);
  const slice = photo.subarray(1, 4);
  const body = photoUploadBody(slice);
  assert.ok(body instanceof ArrayBuffer);
  assert.deepEqual([...new Uint8Array(body)], [1, 2, 3]);
});

test("photo diagnostics expose a status number, not a backend message or key", () => {
  assert.equal(photoStorageStatus({ statusCode: "403", message: "sensitive fixture" }), 403);
  assert.equal(photoStorageStatus({ status: 413 }), 413);
  assert.equal(photoStorageStatus({ status: 400, statusCode: "InvalidMimeType" }), 400);
  assert.equal(photoStorageStatus({ originalError: { status: 400, url: "local fixture not for display" } }), 400);
  for (const bad of [{ statusCode: "403 token" }, { status: 200 }, { message: "Forbidden" }, { status: 401.1 }, null]) {
    assert.equal(photoStorageStatus(bad), undefined);
  }
});

test("photo-only failure advice keeps the draft and does not guess at permissions", async () => {
  const { photoUploadNextStep, PhotoUploadTransferError } = await import("../lib/photoUploadTransport.ts");
  const error = (status) => new PhotoUploadTransferError("storage", status);
  assert.match(photoUploadNextStep(error(400), { staging: true, jpeg: true }), /note the error number and approximate time/i);
  assert.match(photoUploadNextStep(error(400), { staging: true, jpeg: false }), /try a JPEG copy once/i);
  assert.match(photoUploadNextStep(error(415), { staging: false, jpeg: false }), /don't need to retype/i);
  assert.match(photoUploadNextStep(error(403), { staging: true, jpeg: true }), /check(?:ing)? upload access/i);
  assert.match(photoUploadNextStep(error(429), { staging: false, jpeg: true }), /wait a moment/i);
  assert.match(photoUploadNextStep(error(503), { staging: true, jpeg: true }), /same draft/i);
  assert.equal(photoUploadNextStep(new PhotoUploadTransferError("read", 400), { staging: true, jpeg: false }), null);
  assert.equal(photoUploadNextStep({ status: 400, message: "a raw service path" }, { staging: true, jpeg: false }), null);
});

test("rejected JPEG guidance trusts the prepared bytes, not the iPhone's picked filename", async () => {
  const { photoUploadNextStep, PhotoUploadTransferError } = await import("../lib/photoUploadTransport.ts");
  const file = new PhotoUploadTransferError("storage", 400, "image/jpeg");
  const guidance = photoUploadNextStep(file, { staging: true, jpeg: false });
  assert.match(guidance, /note the error number and approximate time/i);
  assert.doesNotMatch(guidance, /try a JPEG/i);
  const alternate = new PhotoUploadTransferError("storage", 415, "image/png");
  assert.match(photoUploadNextStep(alternate, { staging: true, jpeg: true }), /try a JPEG copy/i);
});

test("a delayed Storage receipt keeps the transfer unknown, not rejected or confirmed", async () => {
  const { waitForPhotoStorageReceipt, PhotoUploadTransferError, photoUploadNextStep } =
    await import("../lib/photoUploadTransport.ts");
  let done;
  const original = new Promise((resolve) => { done = resolve; });
  const pending = waitForPhotoStorageReceipt(original, "image/jpeg", 20);
  await assert.rejects(pending, (error) => error instanceof PhotoUploadTransferError &&
    error.phase === "storage" && error.confirmationUnknown && error.status === undefined &&
    /don’t need to retype/.test(photoUploadNextStep(error, { staging: true, jpeg: true })));
  done({ error: null });
  assert.deepEqual(await waitForPhotoStorageReceipt(Promise.resolve({ data: "received" }), "image/png"),
    { data: "received" });
});

test("an explicit size rejection directs the creator to replace the post photo", () => {
  const reply = new PhotoUploadTransferError("storage", 413, "image/jpeg");
  for (const staging of [true, false]) assert.equal(photoUploadNextStep(reply, { staging, jpeg: true }),
    "Choose a smaller copy of the post photo. Your caption and product details will stay in this draft.");
});
