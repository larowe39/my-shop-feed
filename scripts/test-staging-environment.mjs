import assert from "node:assert/strict";
import { test } from "node:test";
import { describeSetupRead, isStagingEnvironment, stagingCatalogRequiresSignIn, stagingLaunchLabel } from "../lib/stagingEnvironment.ts";
import { STAGING_LISTING_PHOTO_ORIGIN } from "../lib/stagingListingPhotos.ts";

test("the staging signal accepts only the designated endpoint", () => {
  assert.equal(isStagingEnvironment(STAGING_LISTING_PHOTO_ORIGIN), true);
  assert.equal(isStagingEnvironment(STAGING_LISTING_PHOTO_ORIGIN + "/"), true);
  assert.equal(isStagingEnvironment(STAGING_LISTING_PHOTO_ORIGIN + "/rest/v1"), false);
  assert.equal(isStagingEnvironment("https://example.com"), false);
  assert.equal(isStagingEnvironment("http://127.0.0.1:54321"), false);
  assert.equal(isStagingEnvironment(""), false);
});

test("launch source labels require Staging and a valid short digest, and identify edits", () => {
  const source = "0123456789ab";
  assert.equal(stagingLaunchLabel("clean:" + source, STAGING_LISTING_PHOTO_ORIGIN), "Started from " + source);
  assert.equal(stagingLaunchLabel("edited:" + source, STAGING_LISTING_PHOTO_ORIGIN), "Started from " + source + " with local edits");
  assert.equal(stagingLaunchLabel("clean:" + source, "https://example.invalid"), null);
  assert.equal(stagingLaunchLabel("clean:" + source + "\n", STAGING_LISTING_PHOTO_ORIGIN), null);
  assert.equal(stagingLaunchLabel("edited:file:///secret.txt", STAGING_LISTING_PHOTO_ORIGIN), null);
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
