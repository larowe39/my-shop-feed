import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { STAGING_ORIGIN } from "./staging/account-deletion-preview.mjs";
import { PHOTO_FIXTURE_BUCKET, buildPhotoCleanupPlan } from "./staging/photo-cleanup-plan.mjs";
import { exerciseLoopbackPhotoCleanup } from "./fixtures/photo-cleanup-loopback.mjs";

const ownerId = "00000000-0000-4000-8000-000000000081";
const controlId = "00000000-0000-4000-8000-000000000082";
const cli = fileURLToPath(new URL("./staging/photo-cleanup-test.mjs", import.meta.url));
const exec = promisify(execFile);

test("the exact stage, private fixture bucket, and distinct valid synthetic identifiers are required", () => {
  const defaults = { ownerId, controlId };
  const plan = buildPhotoCleanupPlan(defaults);
  assert.equal(plan.mode, "plan-only");
  assert.equal(plan.stagingOrigin, STAGING_ORIGIN);
  assert.equal(plan.bucket, PHOTO_FIXTURE_BUCKET);
  assert.deepEqual(plan.owner.paths, [`${ownerId}/fixture-listed.png`, `${ownerId}/fixture-orphan.png`]);
  assert.deepEqual(plan.control.paths, [`${controlId}/fixture-listed.png`, `${controlId}/fixture-orphan.png`]);
  for (const overrides of [
    { url: "https://other.invalid" }, { url: STAGING_ORIGIN + "/storage/v1" },
    { bucket: "product-images" }, { controlId: ownerId }, { ownerId: "not-a-uuid" },
  ]) {
    assert.throws(() => buildPhotoCleanupPlan({ ...defaults, ...overrides }));
  }
});

test("the CLI defaults to plan-only and rejects any hosted execution request", async () => {
  const { stdout } = await exec(process.execPath, [cli]);
  assert.match(stdout, /plan-only/);
  assert.match(stdout, /No credentials read and no network requests sent/);
  await assert.rejects(
    exec(process.execPath, [cli, "--run-staging"]),
    (error) => error.code === 1 && /Hosted actions are not supported/.test(error.stderr),
  );
});

test("actual SDK loopback requests verify both target paths removed and the control bytes unchanged", async () => {
  const record = { removeRequests: 0 };
  assert.deepEqual(await exerciseLoopbackPhotoCleanup({ record }), {
    mode: "loopback", ownerPhotosAbsent: 2, controlPhotosUnchanged: 2, stagingTouched: false,
  });
  assert.equal(record.removeRequests, 1);
});

test("a successful removal response is not enough after partial removal or failed readback", async () => {
  for (const [scenario, expected] of [
    ["partial", /Target photo inventory did not match/],
    ["inventory_failed", /Target photo inventory could not be verified/],
    ["control_missing", /Control photo inventory did not match/],
  ]) {
    const record = { removeRequests: 0 };
    await assert.rejects(exerciseLoopbackPhotoCleanup({ scenario, record }), expected);
    assert.equal(record.removeRequests, 1, "verification must never trigger another removal");
  }
});
