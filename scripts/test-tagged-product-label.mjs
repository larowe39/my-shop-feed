import assert from "node:assert/strict";
import { test } from "node:test";
import { exactTaggedProductLabel, validCatalogTagId } from "../lib/taggedProductLabel.ts";

const ID = "00000000-0000-4000-8000-000000000142";
const OTHER = "00000000-0000-4000-8000-000000000143";
test("show only the exact catalog name and model for the current tag", () => {
  assert.equal(validCatalogTagId("other"), false);
  assert.equal(validCatalogTagId(ID), true);
  assert.equal(exactTaggedProductLabel(ID, { id: OTHER, name: "Unrelated fixture", model_number: "Wrong" }), null);
  assert.deepEqual(exactTaggedProductLabel(ID, { id: ID, name: "  Studio  Speakers ", model_number: " A5 ", alias: "ignored" }), {
    name: "Studio Speakers", model: "A5",
  });
});
test("ignore missing or malformed rows and don't display a duplicated model label", () => {
  for (const row of [null, [], { id: ID, name: "   " }, { id: ID, name: ["not a name"] }]) {
    assert.equal(exactTaggedProductLabel(ID, row), null);
  }
  assert.deepEqual(exactTaggedProductLabel(ID, { id: ID, name: "Audio\nBoard", model_number: "audio board" }), {
    name: "Audio Board", model: "",
  });
  const label = exactTaggedProductLabel(ID, { id: ID, name: "X".repeat(200), model_number: "Z".repeat(100) });
  assert.equal(label.name.length, 112);
  assert.equal(label.model.length, 64);
});
