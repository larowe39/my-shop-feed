import { test } from "node:test";
import assert from "node:assert/strict";
import { photoCatalogCaption, undoPhotoCaptionLabel, applyPhotoCaptionLabel } from "../lib/photoCatalogCaption.ts";

test("photo caption draft uses only the exact matched catalog label", () => {
  assert.equal(photoCatalogCaption("Fixture Audio", "Fixture Barcode Speakers"), "Fixture Audio Fixture Barcode Speakers");
  assert.equal(photoCatalogCaption("Fixture Audio", "fixture audio M-3"), "fixture audio M-3");
  assert.equal(photoCatalogCaption("Fixture Audio", "Fixture Audio"), "Fixture Audio");
  assert.equal(photoCatalogCaption("Fixture\tAudio ", "Studio\u202e   Light"), "Fixture Audio Studio Light");
  assert.equal(photoCatalogCaption("Fixture", " \u0000 "), null);
  assert.equal(photoCatalogCaption("", "Known item"), null);
  assert.equal(photoCatalogCaption("Fixture", "Very long descriptive override ".repeat(7)), null);
});

test("only a blank caption accepts an offer and undo never clears independently typed words", () => {
  const label = "Fixture Audio Speakers";
  assert.deepEqual(applyPhotoCaptionLabel({ text: "" }, label), { text: label, suggested: label });
  assert.deepEqual(applyPhotoCaptionLabel({ text: "My description" }, label), { text: "My description" });
  assert.deepEqual(applyPhotoCaptionLabel({ text: " " }, label), { text: " " });
  assert.deepEqual(undoPhotoCaptionLabel({ text: label, suggested: label }, label), { text: "" });
  assert.deepEqual(undoPhotoCaptionLabel({ text: label }, label), { text: label });
  assert.deepEqual(undoPhotoCaptionLabel({ text: "My description" }, label), { text: "My description" });
});
