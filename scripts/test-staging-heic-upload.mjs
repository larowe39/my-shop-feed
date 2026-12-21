import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { isStagingPhotoUpload, prepareStagingListingPhoto, STAGING_PHOTO_BUCKET_BYTES } from "../lib/stagingHeicUpload.ts";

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
    const out = await prepareStagingListingPhoto(selected, fileType, "ios", async (uri) => {
      assert.equal(uri, iphone.uri);
      ++conversions;
      return jpeg;
    });
    assert.deepEqual(out.format, { extension: "jpg", contentType: "image/jpeg" });
    assert.equal(out.bytes, jpeg);
  }
  assert.equal(conversions, 2);
  const compatible = await prepareStagingListingPhoto(iphone, jpeg, "ios", noConversion);
  assert.equal(compatible.format.extension, "jpg");
  assert.equal(compatible.bytes, jpeg);
});

test("legacy portable image bytes stay unchanged; web HEIC is stopped with clear guidance", async () => {
  const portable = Buffer.from("89504e470d0a1a0a0000000d494844520000000100000001", "hex");
  const result = await prepareStagingListingPhoto({ ...iphone, fileName:"photo.png" }, portable, "web", noConversion);
  assert.equal(result.bytes, portable);
  assert.equal(result.format.contentType, "image/png");
  await assert.rejects(prepareStagingListingPhoto(iphone, fileType, "web", noConversion), /use the iPhone app or choose a JPEG/);
});

test("encoded PNG, JPEG, and WebP use their own media type even if the picker labels them as a different kind", async () => {
  const png = Buffer.from("89504e470d0a1a0a0000000d494844520000000100000001", "hex");
  const webp = Buffer.from("5249464610000000574542505650384c04000000", "hex");
  for (const [bytes, extension, contentType] of [[png, "png", "image/png"],
    [webp, "webp", "image/webp"], [jpeg, "jpg", "image/jpeg"]]) {
    const input = { ...iphone, fileName: extension === "jpg" ? "old.png" : "old.jpg", mimeType: "image/heic" };
    const out = await prepareStagingListingPhoto(input, bytes, "ios", noConversion);
    assert.deepEqual(out.format, { extension, contentType });
    assert.equal(out.bytes, bytes);
  }
  const mislabeled = { ...iphone, fileName: "misleading.jpg", mimeType: "image/jpeg" };
  for (const bytes of [Buffer.from("not a jpeg"), Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from("RIFF1234WAVE12345678")]) {
    await assert.rejects(prepareStagingListingPhoto(mislabeled, bytes, "ios", noConversion), /couldn’t be opened/);
  }
  const tooLarge = Buffer.alloc(STAGING_PHOTO_BUCKET_BYTES + 1);
  png.copy(tooLarge);
  await assert.rejects(prepareStagingListingPhoto(mislabeled, tooLarge, "ios", noConversion), /under 5 MB/);
});

test("invalid containers, unsupported sequences, unsafe dimensions, source and encoder failure stay fail-closed", async () => {
  for (const bad of [heic("avif"), heic("msf1","hevc"), heic("mif1"), heic("heic","avis"), Buffer.from("not heic")]) {
    await assert.rejects(prepareStagingListingPhoto(iphone, bad, "ios", noConversion));
  }
  await assert.rejects(prepareStagingListingPhoto({ ...iphone, height: 100000 }, fileType, "ios", noConversion), /smaller/);
  await assert.rejects(prepareStagingListingPhoto({ ...iphone, uri: "https://example.invalid/sample.heic" }, fileType, "ios", noConversion), /smaller/);
  await assert.rejects(prepareStagingListingPhoto(iphone, fileType, "ios", async () => fileType), /Couldn’t convert/);
  await assert.rejects(prepareStagingListingPhoto(iphone, fileType, "ios", async () => { throw Error("private path"); }), /Couldn’t convert/);
});

test("only an eligible large iPhone JPEG is converted, with a smaller verified derivative required", async () => {
  const original = Buffer.alloc(STAGING_PHOTO_BUCKET_BYTES + 16);
  original.set(jpeg);
  original.set([255, 217], original.length - 2);
  const picked = { ...iphone, fileName: "original.jpg" };
  let converted = 0;
  const ready = await prepareStagingListingPhoto(picked, original, "ios", async () => { converted++; return jpeg; });
  assert.equal(converted, 1);
  assert.equal(ready.bytes, jpeg);
  assert.equal(ready.format.contentType, "image/jpeg");
  await assert.rejects(prepareStagingListingPhoto(picked, original, "web", noConversion), /under 5 MB/);
  await assert.rejects(prepareStagingListingPhoto({ ...picked, width: undefined }, original, "ios", noConversion), /smaller/);
  await assert.rejects(prepareStagingListingPhoto(picked, original, "ios", async () => original), /Couldn’t make a smaller copy/);
  const largePng = Buffer.alloc(STAGING_PHOTO_BUCKET_BYTES + 16);
  Buffer.from("89504e470d0a1a0a0000000d494844520000000100000001", "hex").copy(largePng);
  await assert.rejects(prepareStagingListingPhoto(picked, largePng, "ios", noConversion), /under 5 MB/);
});

test("a slow native conversion cannot hand off late bytes; only an explicit new attempt may proceed", async () => {
  let finishNative;
  const nativeConversion = new Promise((resolve) => { finishNative = resolve; });
  let calls = 0;
  let handedOff = false;
  const previous = prepareStagingListingPhoto(iphone, fileType, "ios", () => {
    calls++;
    return nativeConversion;
  }, 1).then(() => { handedOff = true; });
  await assert.rejects(previous, /Preparing this photo took too long/);
  assert.equal(calls, 1);
  finishNative(jpeg);
  await nativeConversion;
  assert.equal(handedOff, false);
  const ready = await prepareStagingListingPhoto(iphone, fileType, "ios", async () => {
    calls++;
    return jpeg;
  }, 100);
  assert.equal(calls, 2);
  assert.equal(ready.bytes, jpeg);
});

test("ordinary compatible uploads do not start or wait for a converter", async () => {
  const ready = await prepareStagingListingPhoto(iphone, jpeg, "ios", noConversion, 1);
  assert.equal(ready.bytes, jpeg);
});

test("the optional browser JPEG path only returns a bounded fresh derivative", async () => {
  const large = Buffer.alloc(STAGING_PHOTO_BUCKET_BYTES + 16);
  large.set(jpeg);
  const picked = { ...iphone, uri: "blob:https://fixture.invalid/photo", fileName: "mislabeled.heic" };
  const convert = async (input, signal) => {
    assert.equal(input, large);
    assert.equal(signal.aborted, false);
    return jpeg;
  };
  await assert.rejects(prepareStagingListingPhoto(picked, large, "web", noConversion), /under 5 MB/);
  const ready = await prepareStagingListingPhoto(picked, large, "web", noConversion, 50, convert);
  assert.equal(ready.bytes, jpeg);
  assert.equal(ready.format.contentType, "image/jpeg");
  await assert.rejects(prepareStagingListingPhoto({ ...picked, width: 0 }, large, "web", noConversion, 50, noConversion), /smaller/);
  await assert.rejects(prepareStagingListingPhoto(picked, fileType, "web", noConversion, 50, noConversion), /use the iPhone app/);
  await assert.rejects(prepareStagingListingPhoto(picked, large, "web", noConversion, 50, async () => large), /smaller JPEG/);
  let converterSignal;
  await assert.rejects(prepareStagingListingPhoto(picked, large, "web", noConversion, 1, (_input, signal) => {
    converterSignal = signal;
    return new Promise(() => {});
  }), /too long/);
  assert.ok(converterSignal.aborted);
});
