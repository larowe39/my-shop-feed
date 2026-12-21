import assert from "node:assert/strict";
import { test } from "node:test";
import { finishPublicPhotoAttempt, retryPublicPhotoAttempt } from "../lib/publicPhotoAttempt.ts";

const first = { attempt: 0, phase: "loading" };

test("an abandoned first load cannot notify Recently Viewed during a newer or failed retry", () => {
  const old = () => assert.fail("abandoned load callback");
  const failed = finishPublicPhotoAttempt(first, 0, "failed", old);
  assert.equal(failed.afterLoad, undefined);
  const replacement = retryPublicPhotoAttempt(failed);
  assert.equal(finishPublicPhotoAttempt(replacement, 0, "loaded", old), replacement);
  const retryFailed = finishPublicPhotoAttempt(replacement, 1, "failed");
  assert.equal(finishPublicPhotoAttempt(retryFailed, 1, "loaded", old), retryFailed);
  assert.equal(retryFailed.afterLoad, undefined);
});

test("only the first accepted completion can carry that attempt's notification", () => {
  let accepted = 0;
  const retry = retryPublicPhotoAttempt(finishPublicPhotoAttempt(first, 0, "failed"));
  const done = finishPublicPhotoAttempt(retry, 1, "loaded", () => { accepted++; });
  assert.equal(accepted, 0, "the reducer has no side effects");
  assert.equal(finishPublicPhotoAttempt(done, 1, "loaded", () => assert.fail("duplicate callback")), done);
  assert.equal(finishPublicPhotoAttempt(done, 1, "failed"), done);
  done.afterLoad();
  assert.equal(accepted, 1);
});

test("a pending or accepted image does not restart and only two retries are allowed", () => {
  assert.equal(retryPublicPhotoAttempt(first), first);
  const loaded = finishPublicPhotoAttempt(first, 0, "loaded");
  assert.equal(retryPublicPhotoAttempt(loaded), loaded);
  let state = first;
  for (const attempt of [0, 1]) {
    state = retryPublicPhotoAttempt(finishPublicPhotoAttempt(state, attempt, "failed"));
    assert.deepEqual(state, { attempt: attempt + 1, phase: "loading" });
  }
  const final = finishPublicPhotoAttempt(state, 2, "failed");
  assert.equal(retryPublicPhotoAttempt(final), final);
});

test("an earlier attempt’s deadline cannot replace a loaded photo or interrupt a newer try", () => {
  const loaded = finishPublicPhotoAttempt(first, 0, "loaded");
  assert.equal(finishPublicPhotoAttempt(loaded, 0, "failed"), loaded);
  const expired = finishPublicPhotoAttempt(first, 0, "failed");
  const retry = retryPublicPhotoAttempt(expired);
  assert.equal(finishPublicPhotoAttempt(retry, 0, "failed"), retry);
  const recovered = finishPublicPhotoAttempt(retry, 1, "loaded");
  assert.equal(finishPublicPhotoAttempt(recovered, 1, "failed"), recovered);
});
