import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { describeStagingPhotoReadiness as describe } from "./interpret-staging-photo-readiness.mjs";

const configured = {
  bucket_exists: true, bucket_is_private: true, bucket_max_bytes: "5242880", bucket_allows_jpeg: true,
  storage_rls_enabled: true, authenticated_storage_insert_grant: true,
  expected_fixture_insert_policy_present: true, expected_fixture_scope_policy_present: true,
};
const stateOf = (result, code) => result.checks.find((entry) => entry.code === code)?.state;

test("fully configured metadata never claims an actual account or upload was verified", () => {
  const result = describe([configured], 1000);
  assert.equal(result.state, "configured");
  assert.equal(result.bucketMaxBytes, 5242880);
  assert.equal(stateOf(result, "prepared-photo-fits-known-bucket-limit"), "present");
  assert.equal(result.fixtureAuthorizationVerified, false);
  assert.equal(result.actualUploadVerified, false);
});

test("missing, public, restricted, and unknown settings stay distinct from proof of upload", () => {
  const missing = describe({ ...configured, bucket_exists: false, bucket_is_private: null,
    bucket_allows_jpeg: null, bucket_max_bytes: null });
  assert.equal(missing.state, "needs-review");
  assert.equal(stateOf(missing, "expected-private-bucket"), undefined);
  const denied = describe({ ...configured, bucket_is_private: false, bucket_allows_jpeg: false,
    expected_fixture_insert_policy_present: false }, 5242881);
  for (const c of ["expected-private-bucket", "jpeg-allowed", "prepared-photo-fits-known-bucket-limit",
    "expected-stage-insert-policy-present"]) assert.equal(stateOf(denied, c), "review");
  const unknown = describe({ ...configured, bucket_max_bytes: null }, 1000);
  assert.equal(unknown.state, "incomplete");
  assert.equal(stateOf(unknown, "prepared-photo-fits-known-bucket-limit"), "unknown");
});

test("the offline CLI never prints logs, identifiers, or an untrusted value in an error", () => {
  const filename = new URL("./interpret-staging-photo-readiness.mjs", import.meta.url).pathname;
  const run = (input) => spawnSync(process.execPath, [filename], { input, encoding: "utf8" });
  for (const input of ["private fixture source not JSON", JSON.stringify({ ...configured,
    bucket_max_bytes: "private fixture path" }), JSON.stringify({ ...configured, user: "private fixture ID" })]) {
    const result = run(input);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /private fixture/);
  }
  const result = run(JSON.stringify(configured));
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).actualUploadVerified, false);
});
