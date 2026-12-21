import assert from "node:assert/strict";
import test from "node:test";
import { photoPublishDiagnostic } from "../lib/photoPublishDiagnostic.ts";
import { prepareStagingListingPhoto, StagingHeicUploadError } from "../lib/stagingHeicUpload.ts";
import { PhotoUploadTransferError } from "../lib/photoUploadTransport.ts";

test("a diagnostic retains only a known workflow phase and HTTP status, not the photo link or request body", () => {
  const privateUrl = "https://example.invalid/photo?signature=secret";
  const response = {
    status: 503, url: privateUrl,
    text: () => assert.fail("diagnostics must not read an error response body"),
  };
  assert.deepEqual(photoPublishDiagnostic("review", { context: response, message: privateUrl }),
    { stage: "review", status: 503 });
  assert.deepEqual(photoPublishDiagnostic("photo", new PhotoUploadTransferError("storage", 400)),
    { stage: "photo", status: 400, photoPhase: "storage" });
});

test("insert failures keep the safe SQL state but discard identifiers, text, and unusual error codes", () => {
  const secret = { details: "signed-in owner", message: "private profile", code: "42501", token: "not for chat" };
  assert.deepEqual(photoPublishDiagnostic("insert", secret), { stage: "insert", sqlState: "42501" });
  assert.deepEqual(photoPublishDiagnostic("review", secret), { stage: "review" });
  assert.deepEqual(photoPublishDiagnostic("insert", { ...secret, code: "not-for-chat" }), { stage: "insert" });
});

test("a local photo preparation rejection is distinguishable from Storage without leaking file data", async () => {
  const photo = { uri: "file:///fixtures/should-not-be-reported.jpg", mimeType: "image/jpeg" };
  await assert.rejects(
    prepareStagingListingPhoto(photo, Uint8Array.of(0, 0, 0), "web", async () => assert.fail("unexpected converter")),
    (err) => {
      assert.ok(err instanceof StagingHeicUploadError);
      assert.match(err.message, /Choose a JPEG or PNG copy/);
      const internalDetails = { status: 400, message: photo.uri, raw: photo };
      assert.deepEqual(photoPublishDiagnostic("photo", Object.assign(err, internalDetails)),
        { stage: "photo", photoPhase: "prepare", preparation: "unrecognized-format" });
      return true;
    },
  );
  assert.deepEqual(photoPublishDiagnostic("photo", new PhotoUploadTransferError("read")),
    { stage: "photo", photoPhase: "read" });
});
