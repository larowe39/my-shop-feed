import assert from "node:assert/strict";
import { test } from "node:test";
import { isStagingPhotoUpload, prepareStagingListingPhoto } from "../lib/stagingHeicUpload.ts";

const iphone = { uri: "file:///fixtures/sample.HEIC", fileName: "sample.HEIC", width: 3024, height: 4032 };
const heic = (major, ...brands) => {
  const b = Buffer.alloc(16 + brands.length * 4);
  b.writeUInt32BE(b.length);
  b.write("ftyp" + major, 4);
  for (const [i, brand] of brands.entries()) b.write(brand, 16 + i * 4);
  return b;
};
const fileType = heic("mif1", "heic", "miaf");
const jpeg = Uint8Array.of(255,216,255,0,255,217); // signature stub; native decode is separate
const noConversion = async () => assert.fail("Unexpected native conversion");

test("staging selector never enables normalization in production", () => {
  assert.equal(isStagingPhotoUpload("https://vmyxehlsuxkgfebbbzmv.supabase.co/"), true);
  assert.equal(isStagingPhotoUpload("https://vmyxehlsuxkgfebbbzmv.supabase.co.example.invalid"), false);
  assert.equal(isStagingPhotoUpload("https://yinqxqoaeguojakesrrb.supabase.co"), false);
});

test("only the converted JPEG derivative is returned, even with stale JPEG source metadata", async () => {
  let conversions = 0;
  for (const selected of [iphone, { ...iphone, fileName:"picked.jpg", mimeType:"image/jpeg" }]) {
    const out = await prepareStagingListingPhoto(selected, fileType, null, "ios", async (uri) => {
      assert.equal(uri, iphone.uri);
      ++conversions;
      return jpeg;
    });
    assert.deepEqual(out.format, { extension: "jpg", contentType: "image/jpeg" });
    assert.equal(out.bytes, jpeg);
  }
  assert.equal(conversions, 2);
  const compatible = await prepareStagingListingPhoto(iphone, jpeg, "image/heic", "ios", noConversion);
  assert.equal(compatible.format.extension, "jpg");
  assert.equal(compatible.bytes, jpeg);
});

test("legacy portable image bytes stay unchanged; web HEIC is stopped with clear guidance", async () => {
  const portable = Buffer.from([137,80,78,71]);
  const result = await prepareStagingListingPhoto({ ...iphone, fileName:"photo.png" }, portable, "image/png", "web", noConversion);
  assert.equal(result.bytes, portable);
  assert.equal(result.format.contentType, "image/png");
  await assert.rejects(prepareStagingListingPhoto(iphone, fileType, null, "web", noConversion), /use the iPhone app or choose a JPEG/);
});

test("invalid containers, unsupported sequences, unsafe dimensions, source and encoder failure stay fail-closed", async () => {
  for (const bad of [heic("avif"), heic("msf1","hevc"), heic("mif1"), heic("heic","avis"), Buffer.from("not heic")]) {
    await assert.rejects(prepareStagingListingPhoto(iphone, bad, null, "ios", noConversion));
  }
  await assert.rejects(prepareStagingListingPhoto({ ...iphone, height: 100000 }, fileType, null, "ios", noConversion), /smaller/);
  await assert.rejects(prepareStagingListingPhoto({ ...iphone, uri: "https://example.invalid/sample.heic" }, fileType, null, "ios", noConversion), /smaller/);
  await assert.rejects(prepareStagingListingPhoto(iphone, fileType, null, "ios", async () => fileType), /Couldn’t convert/);
  await assert.rejects(prepareStagingListingPhoto(iphone, fileType, null, "ios", async () => { throw Error("private path"); }), /Couldn’t convert/);
});
