import assert from "node:assert/strict";
import test from "node:test";
import { createStoreLaunchGuard } from "../lib/storeLaunchGuard.ts";

test("blocks pending and rapid repeat launches, then allows an intentional retry", async () => {
  let time = 100;
  const launch = createStoreLaunchGuard(() => time);
  let done;
  const pending = launch("store A", () => new Promise((resolve) => { done = resolve; }));
  const unexpected = async () => assert.fail("duplicate launch");
  assert.equal(await launch("store A", unexpected), "ignored");
  done();
  assert.equal(await pending, "opened");
  time += 500;
  assert.equal(await launch("store A", unexpected), "ignored");
  time += 151;
  assert.equal(await launch("store A", async () => {}), "opened");
});

test("allows an immediate retry after failure", async () => {
  const launch = createStoreLaunchGuard(() => 0);
  assert.equal(await launch("store A", async () => { throw new Error("fixture failure"); }), "failed");
  assert.equal(await launch("store A", async () => {}), "opened");
});

test("another listing can open and ignores the stale outcome of the previous listing", async () => {
  const launch = createStoreLaunchGuard(() => 0);
  let rejectOld;
  const old = launch("store A", () => new Promise((_, reject) => { rejectOld = reject; }));
  assert.equal(await launch("store B", async () => {}), "opened");
  rejectOld(new Error("fixture failure"));
  assert.equal(await old, "ignored");
  assert.equal(await launch("store B", async () => assert.fail("duplicate launch")), "ignored");
});
