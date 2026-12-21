import assert from "node:assert/strict";
import { test } from "node:test";
import { privateCollectionStorageCopy } from "../lib/privateCollectionCopy.ts";

test("browser copy explains tab scope and does not imply sync", () => {
  for (const independent of [true, false]) for (const surface of ["profile", "picker"]) {
    assert.match(privateCollectionStorageCopy({ web: true, independent, surface }), /browser tab/);
    assert.doesNotMatch(privateCollectionStorageCopy({ web: true, independent, surface }), /on this device/);
  }
});

test("native copy explains device-local membership and distinguishes Saved", () => {
  assert.match(privateCollectionStorageCopy({ web: false, independent: true, surface: "profile" }), /on this device and don’t sync/);
  assert.match(privateCollectionStorageCopy({ web: false, independent: true, surface: "picker" }), /Adding a photo won’t change Saved/);
  assert.match(privateCollectionStorageCopy({ web: false, independent: false, surface: "profile" }), /Only saved photos/);
});
