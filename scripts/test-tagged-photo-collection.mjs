import assert from "node:assert/strict";
import { test } from "node:test";
import { exactTaggedPhotos } from "../lib/taggedPhotoCollection.ts";
const tag = "00000000-0000-4000-8000-000000000135";
const other = "00000000-0000-4000-8000-000000000136";

test("a tagged photo collection doesn't match titles or neighboring catalog IDs", () => {
  const posts = [
    { id: "original", catalog_product_id: tag },
    { id: "same", catalog_product_id: tag },
    { id: "same", catalog_product_id: tag },
    { id: "different", catalog_product_id: other, title: tag },
    { id: "loose", catalog_product_id: null, title: tag },
  ];
  assert.deepEqual(exactTaggedPhotos(posts, tag, "original").map((p) => p.id), ["same"]);
  assert.deepEqual(exactTaggedPhotos(posts, ""), []);
  assert.deepEqual(exactTaggedPhotos(posts, "partial"), []);
});
