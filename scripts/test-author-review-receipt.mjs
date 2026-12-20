import assert from "node:assert/strict";
import test from "node:test";
import { applyAuthorReviewOutcome, expireAuthorReviewNotice, runAuthorPhotoReview } from "../lib/authorReviewReceipt.ts";

const noFailure = () => assert.fail("unexpected review failure");
const defaultReview = { queue: async () => {}, request: async () => true, queueFailed: noFailure, requestFailed: noFailure };

test("a switch while preparing review never makes another request under the new account", async () => {
  let current = true;
  let release;
  const queue = new Promise((resolve) => { release = resolve; });
  const finished = runAuthorPhotoReview({ ...defaultReview, isCurrentOwner: () => current,
    queue: () => queue, request: async () => assert.fail("the original account is no longer active") });
  current = false;
  release();
  assert.equal(await finished, null);
});

test("an unavailable queue or result never reverses the saved post", async () => {
  let errors = 0;
  assert.equal(await runAuthorPhotoReview({ ...defaultReview, isCurrentOwner: () => true, queue: async () => { throw new Error("queue"); },
    queueFailed: () => { errors++; }, request: async () => false }), "unconfirmed");
  assert.equal(errors, 1);
  assert.equal(await runAuthorPhotoReview({ ...defaultReview, isCurrentOwner: () => true }), "requested");
});

test("a review response already in flight has no receipt effect after changing accounts", async () => {
  let current = true;
  let start;
  let finish;
  const began = new Promise((resolve) => { start = resolve; });
  const response = new Promise((resolve) => { finish = resolve; });
  const verdict = runAuthorPhotoReview({ ...defaultReview, isCurrentOwner: () => current,
    request: () => { start(); return response; } });
  await began;
  current = false;
  finish(true);
  assert.equal(await verdict, null);
});

test("a late review result cannot change a cleared or newer receipt", () => {
  const old = Symbol();
  const fresh = { message: "Post saved.", listingId: "new", receipt: Symbol() };
  assert.equal(applyAuthorReviewOutcome(null, old, "unconfirmed"), null);
  assert.equal(applyAuthorReviewOutcome(fresh, old, "unconfirmed"), fresh);
  assert.deepEqual(applyAuthorReviewOutcome(fresh, fresh.receipt, "requested"), { ...fresh, review: "requested" });
});

test("a long review stops looking active without replacing a result or a newer receipt", () => {
  const token = Symbol();
  const waiting = { message: "Post saved.", receipt: token };
  assert.deepEqual(expireAuthorReviewNotice(waiting, token), { ...waiting, review: "unconfirmed" });
  assert.equal(expireAuthorReviewNotice(waiting, Symbol()), waiting);
  const requested = { ...waiting, review: "requested" };
  assert.equal(expireAuthorReviewNotice(requested, token), requested);
});
