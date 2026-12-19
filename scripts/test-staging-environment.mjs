import assert from "node:assert/strict";
import { test } from "node:test";
import { describeSetupRead, isStagingEnvironment, stagingCatalogRequiresSignIn } from "../lib/stagingEnvironment.ts";
import { STAGING_LISTING_PHOTO_ORIGIN } from "../lib/stagingListingPhotos.ts";

test("the staging signal accepts only the designated endpoint", () => {
  assert.equal(isStagingEnvironment(STAGING_LISTING_PHOTO_ORIGIN), true);
  assert.equal(isStagingEnvironment(STAGING_LISTING_PHOTO_ORIGIN + "/"), true);
  assert.equal(isStagingEnvironment(STAGING_LISTING_PHOTO_ORIGIN + "/rest/v1"), false);
  assert.equal(isStagingEnvironment("https://example.com"), false);
  assert.equal(isStagingEnvironment("http://127.0.0.1:54321"), false);
  assert.equal(isStagingEnvironment(""), false);
});

test("setup logging returns fixed categories and never includes an API message", () => {
  assert.equal(describeSetupRead(null), "OK");
  assert.equal(describeSetupRead({ code: "PGRST205", message: "synthetic internal table detail" }), "schema mismatch");
  assert.equal(describeSetupRead({ code: "42P01" }), "schema mismatch");
  assert.equal(describeSetupRead({ code: "42501" }), "permission denied");
  assert.equal(describeSetupRead({ code: "unknown current error", message: "synthetic request data" }), "unavailable");
});


test("a catalog sign-in prompt is specific to guest permission denial on Staging", () => {
  assert.equal(stagingCatalogRequiresSignIn(null, "42501", STAGING_LISTING_PHOTO_ORIGIN), true);
  assert.equal(stagingCatalogRequiresSignIn("fixture-user", "42501", STAGING_LISTING_PHOTO_ORIGIN), false);
  assert.equal(stagingCatalogRequiresSignIn(null, "503", STAGING_LISTING_PHOTO_ORIGIN), false);
  assert.equal(stagingCatalogRequiresSignIn(null, "42501", "https://example.invalid"), false);
  assert.equal(stagingCatalogRequiresSignIn(null, undefined, STAGING_LISTING_PHOTO_ORIGIN), false);
});
