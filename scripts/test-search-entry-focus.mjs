import assert from "node:assert/strict";
import { test } from "node:test";
import { requestSearchEntryFocus, takeSearchEntryFocus } from "../lib/searchEntryFocus.ts";

test("a keyboard handoff can be taken only once and never by another viewer", () => {
  const source = {};
  requestSearchEntryFocus("first", source, 100);
  assert.equal(takeSearchEntryFocus("second", 101), null);
  assert.equal(takeSearchEntryFocus("first", 102), null);
  requestSearchEntryFocus("first", source, 200);
  assert.equal(takeSearchEntryFocus("first", 201), source);
  assert.equal(takeSearchEntryFocus("first", 202), null);
});

test("expired transitions and a later pointer gesture cannot move focus", () => {
  const source = {};
  requestSearchEntryFocus(undefined, source, 100);
  assert.equal(takeSearchEntryFocus(undefined, 1600), null);
  requestSearchEntryFocus(undefined, source, 100);
  requestSearchEntryFocus(undefined, null, 101);
  assert.equal(takeSearchEntryFocus(undefined, 102), null);
});
