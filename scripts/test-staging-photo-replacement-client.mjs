import assert from "node:assert/strict";
import { test } from "node:test";
import { photoReplacementConfirmed, photoReplacementEnabled } from "../lib/stagingPhotoReplacement.ts";

const stage = "https://vmyxehlsuxkgfebbbzmv.supabase.co";
const owner = "d7915650-ffbf-4c8c-a7a7-1585f0f5f364";
const other = "dce1f651-5498-47e9-8fae-f6c342ba3ec2";
const listingId = "00000000-0000-4000-8000-000000000002";
const photo = stage + "/storage/v1/object/public/product-images/" + owner + "/1797623000000-a1.png";

test("only the owner of an exact staging fixture gets the opt-in replacement control", () => {
  assert.equal(photoReplacementEnabled(stage, "1", owner, owner), true);
  for (const args of [
    [stage, undefined, owner, owner], [stage, "1", owner, other], [stage, "1", owner, undefined],
    [stage + ".example.invalid", "1", owner, owner], [stage, "1", listingId, listingId],
  ]) assert.equal(photoReplacementEnabled(...args), false);
});

test("confirmation requires exactly the requested listing and uploaded photo", () => {
  const row = { id: listingId, image_url: photo };
  assert.equal(photoReplacementConfirmed([row], listingId, photo), true);
  for (const value of [null, [], row, [row, row], [{ ...row, id: owner }], [{ ...row, image_url: null }]]) {
    assert.equal(photoReplacementConfirmed(value, listingId, photo), false);
  }
});

test("a readback proves the exact photo only on the intended owner's listing", async () => {
  const { photoReplacementReadbackMatches: matches } = await import("../lib/stagingPhotoReplacement.ts");
  const photo = { id: "fixture-post", user_id: "fixture-owner", image_url: "fixture-photo" };
  assert.equal(matches([photo], photo.id, photo.user_id, photo.image_url), true);
  assert.equal(matches([photo], photo.id, "another-owner", photo.image_url), false);
  assert.equal(matches([photo], "another-post", photo.user_id, photo.image_url), false);
  assert.equal(matches([photo], photo.id, photo.user_id, "older-photo"), false);
  assert.equal(matches([photo, photo], photo.id, photo.user_id, photo.image_url), false);
  assert.equal(matches(null, photo.id, photo.user_id, photo.image_url), false);
});

test("a confirmed local replacement bridges only the unchanged catalog photo", async () => {
  const { expectedReplacementPhoto: expected } = await import("../lib/stagingPhotoReplacement.ts");
  assert.equal(expected("old", { previous: "old", next: "new" }), "new");
  assert.equal(expected("new", { previous: "old", next: "new" }), "new");
  assert.equal(expected("newer", { previous: "old", next: "new" }), "newer");
  assert.equal(expected(null, { previous: "old", next: "new" }), null);
  assert.equal(expected(null, { previous: null, next: "new" }), "new");
  assert.equal(expected("old", null), "old");
});
