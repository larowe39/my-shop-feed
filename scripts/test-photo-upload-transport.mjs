import assert from "node:assert/strict";
import { test } from "node:test";
import { photoStorageStatus, photoUploadBody, preferNativePhotoFile } from "../lib/photoUploadTransport.ts";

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
