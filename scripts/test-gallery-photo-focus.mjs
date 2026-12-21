import assert from "node:assert/strict";
import { test } from "node:test";
import { requestGalleryPhotoFocus, takeGalleryPhotoFocus } from "../lib/galleryPhotoFocus.ts";

test("only the intended photo and viewer get the one-shot handoff", () => {
  const source = {};
  requestGalleryPhotoFocus("viewer-A/photo-B/tag-A", source, 1);
  assert.equal(takeGalleryPhotoFocus("viewer-B/photo-B/tag-A", 4), null);
  assert.equal(takeGalleryPhotoFocus("viewer-A/photo-C/tag-A", 4), null);
  assert.equal(takeGalleryPhotoFocus("viewer-A/photo-B/tag-B", 4), null);
  assert.equal(takeGalleryPhotoFocus("viewer-A/photo-B/tag-A", 4), source);
  assert.equal(takeGalleryPhotoFocus("viewer-A/photo-B/tag-A", 4), null);
});

test("expiry and deliberate pointer navigation discard keyboard intent", () => {
  const source = {};
  requestGalleryPhotoFocus("photo", source, 1);
  assert.equal(takeGalleryPhotoFocus("photo", 1501), null);
  requestGalleryPhotoFocus("photo", source, 1800);
  requestGalleryPhotoFocus("another photo", null, 1810);
  assert.equal(takeGalleryPhotoFocus("photo", 1820), null);
});
