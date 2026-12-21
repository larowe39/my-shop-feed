import test from "node:test";
import assert from "node:assert/strict";
import { isQuickPhotoGridTouch, nativePhotoGridContact } from "../lib/photoGridTap.ts";

test("only a single original native contact can become a quick photo touch", () => {
  for (const contacts of [undefined, 0, 2, 3]) assert.equal(nativePhotoGridContact("photo", contacts, 200), null);
  const single = nativePhotoGridContact("photo", 1, 200);
  assert.equal(isQuickPhotoGridTouch(single, "photo", 327), true);
  assert.equal(isQuickPhotoGridTouch(single, "different", 327), false);
  assert.equal(isQuickPhotoGridTouch(single, "photo", 199), false);
  assert.equal(isQuickPhotoGridTouch(single, "photo", 580), true);
  assert.equal(isQuickPhotoGridTouch(single, "photo", 581), false);
});

test("a browser keyboard click is never interpreted as a second finger tap", () => {
  const single = nativePhotoGridContact("photo", 1, 200);
  assert.equal(isQuickPhotoGridTouch(single, "photo", 325, 0), false);
  assert.equal(isQuickPhotoGridTouch(single, "photo", 325, 1), true);
  assert.equal(isQuickPhotoGridTouch(null, "photo", 325, 1), false);
  assert.equal(nativePhotoGridContact("photo", 1, Number.NaN), null);
});
