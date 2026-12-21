import assert from "node:assert/strict";
import { test } from "node:test";
import { photoSuggestionAnnouncement as announce } from "../lib/photoSuggestionAnnouncement.ts";

const visible = { current: true, foreground: true };

test("scan announces only available results using fixed, non-private language", () => {
  assert.match(announce({ ...visible, phase: "unreadable" }), /No readable/);
  assert.match(announce({ ...visible, phase: "ambiguous" }), /More than one product barcode/);
  for (const phase of ["decoded", "index-result"]) {
    assert.match(announce({ ...visible, phase, catalog: "match" }), /Review it before adding/);
    assert.match(announce({ ...visible, phase, catalog: "partial" }), /Some catalog matches couldn’t be checked.*retry/i);
    assert.match(announce({ ...visible, phase, catalog: "missing" }), /No catalog match/);
    assert.match(announce({ ...visible, phase, catalog: "unavailable" }), /couldn’t be checked/);
  }
  const detail = { ...visible, phase: "index-result", catalog: "match", code: "012345678905",
    caption: "private placeholder", uri: "file:///fixture.png", model: "Synthetic SKU" };
  assert.doesNotMatch(announce(detail), /012345678905|private placeholder|file:|Synthetic SKU/);
});

test("unavailable screens and pending recognition do not speak a photo result", () => {
  for (const phase of [undefined, "pending", "index-read", "decoded", "index-result"]) {
    assert.equal(announce({ ...visible, phase }), null);
  }
  assert.equal(announce({ ...visible, current: false, phase: "index-result", catalog: "match" }), null);
  assert.equal(announce({ ...visible, foreground: false, phase: "ambiguous" }), null);
});
