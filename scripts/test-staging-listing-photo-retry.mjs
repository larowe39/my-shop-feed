import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canRetryStagingListingPhotoStatus, MAX_STAGING_LISTING_PHOTO_RETRIES,
  readStagingListingPhoto, stagingPreviewUnavailableAfterPublish, STAGING_LISTING_PHOTO_ORIGIN,
} from "../lib/stagingListingPhotos.ts";

test("only temporary photo gateway statuses offer up to two manual retries", () => {
  assert.equal(MAX_STAGING_LISTING_PHOTO_RETRIES, 2);
  for (const status of [408, 500, 502, 503, 504]) {
    assert.equal(canRetryStagingListingPhotoStatus(status), true, String(status));
  }
  for (const status of [200, 302, 400, 401, 403, 404, 405, 429, 501]) {
    assert.equal(canRetryStagingListingPhotoStatus(status), false, String(status));
  }
});

test("no-store must be a real response directive, not part of another name", async () => {
  const res = (directive) => new Response(new Uint8Array([1,2,3]), {
    headers: { "Content-Type": "image/png", "Cache-Control": directive },
  });
  assert.deepEqual((await readStagingListingPhoto(res("private, no-store")))?.bytes, Uint8Array.of(1,2,3));
  for (const bad of ["private", "private, x-no-store", "no-store=invalid"]) {
    assert.equal(await readStagingListingPhoto(res(bad)), null);
  }
});

test("a confirmed private Staging post can explain why its preview is unavailable", () => {
  const owner = "00000000-0000-4000-8000-000000000001";
  const stage = STAGING_LISTING_PHOTO_ORIGIN;
  const path = "/storage/v1/object/public/product-images/" + owner + "/1234567890123-a.jpg";
  assert.equal(stagingPreviewUnavailableAfterPublish(stage + path, owner, stage, undefined), true);
  assert.equal(stagingPreviewUnavailableAfterPublish(stage + path, owner, stage + "/", "1"), true,
    "the fixture account is outside the preview allowlist");
  assert.equal(stagingPreviewUnavailableAfterPublish(stage + path, owner, "https://elsewhere.invalid", undefined), false);
  assert.equal(stagingPreviewUnavailableAfterPublish("https://elsewhere.invalid" + path, owner, stage, undefined), false);
  assert.equal(stagingPreviewUnavailableAfterPublish(undefined, owner, stage, undefined), false);
  assert.equal(stagingPreviewUnavailableAfterPublish(stage + path, "", stage, undefined), false);
});
