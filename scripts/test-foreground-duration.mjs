import assert from "node:assert/strict";
import { test } from "node:test";
import { createForegroundDuration } from "../lib/foregroundDuration.ts";

test("skips background time and combines later foreground intervals", () => {
  let time = 0;
  const duration = createForegroundDuration(() => time);
  duration.setActive(true);
  time = 150;
  duration.setActive(false);
  time = 60_150;
  duration.setActive(true);
  time = 60_200;
  assert.equal(duration.finish(), 200);
  assert.equal(duration.finish(), 200);
});

test("starts inactive and does not restart on a repeated active update", () => {
  let time = 4_000;
  const duration = createForegroundDuration(() => time);
  time = 6_000;
  duration.setActive(true);
  time = 6_100;
  duration.setActive(true);
  time = 6_200;
  assert.equal(duration.finish(), 200);
});
