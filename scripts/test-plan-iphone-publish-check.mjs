import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { interpretCopiedStagingStorageReceipt, parsePublishReceiptOptions, planIphonePublishCheck } from "./plan-iphone-publish-check.mjs";

test("an ambiguous Storage 400 asks for a safe check, not a permission change or a repeat publish", () => {
  const result = planIphonePublishCheck(parsePublishReceiptOptions(["--stage", "photo", "--phase", "storage", "--status", "400"]));
  assert.equal(result.problem, "storage-rejected-unspecified");
  assert.match(result.nextChecks.join(" "), /generic 400 does not identify the cause/i);
  assert.match(result.nextChecks.join(" "), /Do not change bucket access/);
  assert.equal(result.actualUploadVerified, false);
  assert.equal(result.actualPostVerified, false);
});

test("same status has a different meaning before Storage, during insert, and after save", () => {
  for (const [input, problem] of [
    [{ stage: "photo", phase: "read", status: "400" }, "phone-photo-read"],
    [{ stage: "photo", status: "400" }, "photo-stage-unspecified"],
    [{ stage: "photo", phase: "storage", status: "403" }, "storage-access-response"],
    [{ stage: "photo", phase: "storage", status: "413" }, "storage-size-response"],
    [{ stage: "photo", phase: "storage", status: "415" }, "storage-type-response"],
    [{ stage: "photo", phase: "storage", status: "503" }, "storage-receipt-unconfirmed"],
    [{ stage: "insert", status: "503" }, "post-write-unconfirmed"],
    [{ stage: "insert", sqlstate: "42501" }, "post-write-reported"],
    [{ stage: "review", status: "400" }, "follow-up-after-post-step"],
    [{ stage: "catalog", status: "400" }, "before-photo-transfer"],
  ]) {
    const answer = planIphonePublishCheck(input);
    assert.equal(answer.problem, problem);
    assert.equal(answer.actualPostVerified, false);
  }
});

test("diagnostic inputs are narrow and invalid values are never echoed", () => {
  const script = fileURLToPath(new URL("./plan-iphone-publish-check.mjs", import.meta.url));
  assert.throws(() => planIphonePublishCheck({ stage: "photo", url: "PRIVATE_FIXTURE" }));
  for (const args of [
    ["--stage", "photo", "--url", "PRIVATE_FIXTURE"],
    ["--stage", "PRIVATE_FIXTURE"], ["--stage", "photo", "--phase", "PRIVATE_FIXTURE"],
    ["--stage", "photo", "--status", "400 PRIVATE_FIXTURE"],
    ["--stage", "review", "--sqlstate", "42501"],
    ["--stage", "insert", "--phase", "read"],
    ["--stage", "photo", "--stage", "photo"],
  ]) {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /PRIVATE_FIXTURE|\/storage\/|sb_secret/);
  }
  const result = spawnSync(process.execPath, [script, "--stage", "insert", "--status", "503"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(JSON.parse(result.stdout).nextChecks.join(" "), /check for the original post first/);
});

test("the copied UI line becomes a not-verified triage record and accepts CRLF from PowerShell", () => {
  const make = (status, date = "2028-02-29", time = "07:08") =>
    `Staging photo upload · HTTP ${status} · ${date} ${time} UTC · No post attempted`;
  for (const [status, problem] of [[400,"storage-rejected-unspecified"],[403,"storage-access-response"],
    [413,"storage-size-response"],[415,"storage-type-response"],[503,"storage-receipt-unconfirmed"]]) {
    const answer = interpretCopiedStagingStorageReceipt(make(status)+"\r\n");
    assert.equal(answer.problem,problem);
    assert.deepEqual(answer.copiedReceipt,{status,utcMinute:"2028-02-29T07:08:00.000Z",postAttemptReported:false});
    assert.equal(answer.actualUploadVerified,false);
    assert.equal(answer.actualPostVerified,false);
  }
  for (const sample of [make(200),make(400,"2027-02-29"),make(400,"2028-13-01"),make(400,"2028-01-01","24:00"),
    " "+make(400),make(400)+"\n\n",make(400)+"\r",make(400)+"\nPRIVATE_FIXTURE",
    make(400).replace("Staging","Production"),make(400).replace("No post attempted","Post saved")]) {
    assert.throws(() => interpretCopiedStagingStorageReceipt(sample),/Do not paste logs/);
  }
});

test("copied diagnostic CLI never echoes bad input or consumes arguments as input", () => {
  const script = fileURLToPath(new URL("./plan-iphone-publish-check.mjs", import.meta.url));
  const line = "Staging photo upload · HTTP 400 · 2028-02-29 07:08 UTC · No post attempted";
  const opts = ({...options}) => ({ encoding:"utf8",timeout:2000,...options });
  const success = spawnSync(process.execPath,[script,"--copied-staging-details"],opts({input:line+"\n"}));
  assert.equal(success.status,0,success.stderr);
  assert.equal(JSON.parse(success.stdout).copiedReceipt.status,400);
  for (const input of [line+"\nhttps://example.invalid/PRIVATE_FIXTURE", "PRIVATE_FIXTURE".repeat(5000),
    Buffer.from([0xff,0xfe,0,0xff])]) {
    const result = spawnSync(process.execPath,[script,"--copied-staging-details"],opts({input}));
    assert.equal(result.status,1);
    assert.equal(result.stdout,"");
    assert.doesNotMatch(result.stderr,/PRIVATE_FIXTURE|example.invalid|TypeError/);
  }
  const mixed = spawnSync(process.execPath,[script,"--copied-staging-details","--stage","photo"],opts({input:line}));
  assert.equal(mixed.status,1);
  assert.equal(mixed.stdout,"");
});
