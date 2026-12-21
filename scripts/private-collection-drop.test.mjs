import { test } from "node:test";
import assert from "node:assert/strict";
import { beginCollectionDrag, moveCollectionDrag, finishCollectionDrag } from "../lib/privateCollectionDrop.ts";
const point = (x, y, identifier = 1) => ({ x, y, identifier });
const lists = [
  { listId: 4, left: 250, top: 180, right: 400, bottom: 225 },
  { listId: 5, left: 250, top: 230, right: 400, bottom: 275 },
];

test("one intentional movement to one target can add the held photo", () => {
  const start = beginCollectionDrag(point(150, 100));
  const drag = moveCollectionDrag(start, point(260, 205));
  assert.equal(finishCollectionDrag(drag, point(260, 205), lists, true), 4);
  assert.equal(finishCollectionDrag(drag, point(260, 255), lists, true), 5);
});

test("a stationary hold, tiny movement, or unexplained release never drops", () => {
  const start = beginCollectionDrag(point(250, 180));
  assert.equal(finishCollectionDrag(start, point(320, 210), lists, true), null);
  const drag = moveCollectionDrag(start, point(256, 186));
  assert.equal(finishCollectionDrag(drag, point(256, 186), lists, true), null);
});

test("cancel, second finger, outside bounds and ambiguous overlap do not write", () => {
  const drag = moveCollectionDrag(beginCollectionDrag(point(150, 100)), point(260, 205));
  assert.equal(finishCollectionDrag(drag, point(260, 205), lists, false), null);
  assert.equal(finishCollectionDrag(drag, point(260, 205, 2), lists, true), null);
  assert.equal(finishCollectionDrag(drag, point(400, 205), lists, true), null);
  assert.equal(finishCollectionDrag(drag, point(260, 205), [...lists, { ...lists[0], listId: 9 }], true), null);
});

test("invalid touches fail closed", () => {
  assert.equal(beginCollectionDrag(point(NaN, 100)), null);
  const start = beginCollectionDrag(point(150, 100));
  assert.equal(moveCollectionDrag(start, point(260, 205, 2)), start);
  assert.equal(finishCollectionDrag(null, point(260, 205), lists, true), null);
});
