import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isBarcodeSourceTooLarge, MAX_BARCODE_SOURCE_BYTES, MAX_BARCODE_SOURCE_PIXELS,
} from "../lib/barcodePhotoSourceSize.ts";
import { BARCODE_SIZE_GUIDANCE, photoSuggestionAnnouncement } from "../lib/photoSuggestionAnnouncement.ts";

test("the exact configured limits are allowed; either real oversize measurement is enough", () => {
  assert.equal(isBarcodeSourceTooLarge({ fileSize: MAX_BARCODE_SOURCE_BYTES, width: 6000, height: 4000 }), false);
  assert.equal(6000 * 4000, MAX_BARCODE_SOURCE_PIXELS);
  assert.equal(isBarcodeSourceTooLarge({ fileSize: MAX_BARCODE_SOURCE_BYTES + 1 }), true);
  assert.equal(isBarcodeSourceTooLarge({ width: 6001, height: 4000, fileSize: 100 }), true);
});
test("missing and malformed measurements do not imply a photo is too large", () => {
  for (const measurement of [{}, { fileSize: null }, { fileSize: Infinity },
    { width: 9000 }, { width: -8000, height: -8000 }, { width: 2, height: 4.5 }]) {
    assert.equal(isBarcodeSourceTooLarge(measurement), false);
  }
});
test("announce the current foreground size outcome without describing the file", () => {
  assert.equal(photoSuggestionAnnouncement({ phase: "too-large", current: true, foreground: true }), BARCODE_SIZE_GUIDANCE);
  assert.equal(photoSuggestionAnnouncement({ phase: "too-large", current: true, foreground: false }), null);
  assert.equal(photoSuggestionAnnouncement({ phase: "too-large", current: false, foreground: true }), null);
});
