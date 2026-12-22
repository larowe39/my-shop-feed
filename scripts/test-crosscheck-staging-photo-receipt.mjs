import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { crosscheckStagingPhotoReceipt as check } from "./crosscheck-staging-photo-receipt.mjs";

const receipt = (status = 400) => `Staging photo upload · HTTP ${status} · 2026-12-21 22:15 UTC · No post attempted`;
const ready = {
  bucket_exists:true,bucket_is_private:true,bucket_max_bytes:5242880,bucket_allows_jpeg:true,
  storage_rls_enabled:true,authenticated_storage_insert_grant:true,
  expected_fixture_insert_policy_present:true,expected_fixture_scope_policy_present:true,
};
const steps = (result) => result.nextSteps.map(({code}) => code);

test("apparent readiness and a generic 400 cannot diagnose the failure, prove authorization or justify retry", () => {
  const result = check({receipt:receipt(),readiness:[ready],preparedJpegBytes:1024});
  assert.equal(result.responseClass,"storage-rejected-unspecified");
  assert.equal(result.metadataState,"configured");
  assert.deepEqual(steps(result),["look-up-short-storage-error"]);
  for (const k of ["causeVerified","fixtureAuthorizationVerified","actualUploadVerified","actualPostVerified"])
    assert.equal(result[k],false);
});

test("do not use an absent, public or unverified bucket to triage a particular creator", () => {
  for (const row of [{...ready,bucket_exists:false,bucket_is_private:null,bucket_allows_jpeg:null,bucket_max_bytes:null},
    {...ready,bucket_is_private:false},{...ready,bucket_is_private:null}]) {
    const result=check({receipt:receipt(403),readiness:row});
    assert.deepEqual(steps(result),["verify-intended-private-staging"]);
    assert.equal(result.causeVerified,false);
  }
});

test("unknown size, oversized JPEG and server reply remain separate reported facts", () => {
  const missingLimit = check({receipt:receipt(413),readiness:{...ready,bucket_max_bytes:null}});
  assert.deepEqual(steps(missingLimit),["review-reported-metadata","verify-prepared-jpeg","look-up-short-storage-error"]);
  const oversized = check({receipt:receipt(),readiness:ready,preparedJpegBytes:5242881});
  assert.equal(oversized.checks.find(({code})=>code==="prepared-photo-fits-known-bucket-limit")?.state,"review");
  assert.equal(oversized.responseClass,"storage-rejected-unspecified");
  assert.equal(oversized.causeVerified,false);
  const reply = check({receipt:receipt(503),readiness:ready});
  assert.equal(reply.responseClass,"storage-receipt-unconfirmed");
  assert.equal(reply.actualPostVerified,false);
});

test("the bounded CLI rejects clutter, malformed metadata, bogus text and secret-like values without quoting any", () => {
  const file = fileURLToPath(new URL("./crosscheck-staging-photo-receipt.mjs",import.meta.url));
  const run = (input) => spawnSync(process.execPath,[file],{input,encoding:"utf8",timeout:3000});
  for (const input of [JSON.stringify({receipt:receipt(),readiness:ready,path:"SENSITIVE_FIXTURE"}),
    JSON.stringify({receipt:receipt()+"\\nSENSITIVE_FIXTURE",readiness:ready}),
    JSON.stringify({receipt:receipt(),readiness:{...ready,bucket_max_bytes:"SENSITIVE_FIXTURE"}}),
    "SENSITIVE_FIXTURE".repeat(3000)]) {
    const result=run(input);
    assert.equal(result.status,1);
    assert.equal(result.stdout,"");
    assert.doesNotMatch(result.stderr,/SENSITIVE_FIXTURE|SyntaxError/);
  }
  const valid=run(JSON.stringify({receipt:receipt(),readiness:ready}));
  assert.equal(valid.status,0,valid.stderr);
  assert.equal(JSON.parse(valid.stdout).receipt.status,400);
});
