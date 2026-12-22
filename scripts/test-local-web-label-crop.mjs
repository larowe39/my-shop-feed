import assert from "node:assert/strict";
import { test } from "node:test";
import { cropLocalWebLabel, normalizeWebLabelCrop } from "../lib/cropLocalWebLabel.ts";

test("crop controls are bounded to the chosen photo and reject invalid geometry", () => {
  assert.deepEqual(normalizeWebLabelCrop({left: -2, top: 111, width: 150, height: 0}),
    {left: 0, top: 88, width: 100, height: 12});
  assert.deepEqual(normalizeWebLabelCrop({left: 20.4, top: 18.9, width: 71, height: 60}),
    {left: 20, top: 19, width: 71, height: 60});
  assert.equal(normalizeWebLabelCrop({left: 0, top: Infinity, width: 60, height: 100}), null);
});

test("an aborted or non-browser crop does not read the supplied photo", async () => {
  let reads = 0;
  class TrackedPhoto extends Blob {
    async arrayBuffer() { reads++; return super.arrayBuffer(); }
  }
  const photo = new TrackedPhoto([new Uint8Array(24)], {type:"image/png"});
  const controller = new AbortController();
  const area = {left: 0, top: 0, width: 60, height: 100};
  controller.abort();
  assert.equal(await cropLocalWebLabel(photo, area, controller.signal), null);
  assert.equal(await cropLocalWebLabel(photo, area, new AbortController().signal), null);
  assert.equal(reads, 0);
});
