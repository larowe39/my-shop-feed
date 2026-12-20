import assert from "node:assert/strict";
import { test } from "node:test";
import { feedPhotoAttempt, feedPhotoCachePolicy, feedPhotoScope } from "../lib/feedPhotoRetry.ts";
import { STAGING_LISTING_PHOTO_ORIGIN } from "../lib/stagingListingPhotos.ts";

test("only the exact listing, photo and visibility can carry a retry", () => {
  const uri = "https://example.invalid/photo.jpg";
  const original = feedPhotoScope("first", uri, "visible");
  const retry = { scope: original, attempt: 2 };
  assert.equal(feedPhotoAttempt(original, retry), 2);
  assert.equal(feedPhotoAttempt(original, null), 0);
  assert.equal(feedPhotoAttempt(feedPhotoScope("second", uri, "visible"), retry), 0);
  assert.equal(feedPhotoAttempt(feedPhotoScope("first", uri + "?revision=2", "visible"), retry), 0);
  assert.equal(feedPhotoAttempt(feedPhotoScope("first", uri, "covered"), retry), 0);
});

test("a manual public reload never changes the private or covered photo path", () => {
  const uri = "https://example.invalid/photo.jpg";
  assert.equal(feedPhotoCachePolicy(uri, "visible", 1), "reload");
  assert.equal(feedPhotoCachePolicy(uri, "visible", 0), undefined);
  assert.equal(feedPhotoCachePolicy(null, "visible", 1), undefined);
  for (const visibility of ["hidden", "covered"]) assert.equal(feedPhotoCachePolicy(uri, visibility, 2), undefined);
  const privatePhoto = STAGING_LISTING_PHOTO_ORIGIN + "/storage/v1/object/public/product-images/test-fixture/photo.jpg";
  assert.equal(feedPhotoCachePolicy(privatePhoto, "visible", 2), undefined);
});
