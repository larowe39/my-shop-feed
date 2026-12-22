import { pathToFileURL } from "node:url";
import { interpretCopiedStagingStorageReceipt } from "./plan-iphone-publish-check.mjs";
import { describeStagingPhotoReadiness } from "./interpret-staging-photo-readiness.mjs";

const limit = 2_048;
const fields = new Set(["receipt", "readiness", "preparedJpegBytes"]);
const help = "Pass only JSON with the copied Staging upload details line and one Stage photo readiness SQL row; preparedJpegBytes is optional.";
const stepLabels = {
  "verify-intended-private-staging": "Confirm this is the intended private Staging environment. Do not retry or broaden access.",
  "review-reported-metadata": "Review the flagged configuration separately from the HTTP status. The receipt alone does not identify its cause.",
  "verify-prepared-jpeg": "Confirm the format and byte count of the prepared JPEG before comparing it with the bucket limit.",
  "look-up-short-storage-error": "If authorized, look up only the short Storage error name around the reported UTC minute; do not resubmit to test a guess.",
};

export function crosscheckStagingPhotoReceipt(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      !Object.hasOwn(data, "receipt") || !Object.hasOwn(data, "readiness") ||
      Object.keys(data).some((key) => !fields.has(key))) throw Error(help);
  const triage = interpretCopiedStagingStorageReceipt(data.receipt);
  const metadata = describeStagingPhotoReadiness(data.readiness, data.preparedJpegBytes);
  const states = new Map(metadata.checks.map(({code,state}) => [code,state]));
  const stop = states.get("product-image-bucket") !== "present" || states.get("expected-private-bucket") !== "present";
  const sizeRelevant = triage.copiedReceipt.status === 413 || triage.copiedReceipt.status === 415;
  const steps = stop ? ["verify-intended-private-staging"] : [
    ...(metadata.state === "configured" ? [] : ["review-reported-metadata"]),
    ...(sizeRelevant && states.get("prepared-photo-fits-known-bucket-limit") !== "present" ? ["verify-prepared-jpeg"] : []),
    "look-up-short-storage-error",
  ];
  return {
    scope:"offline comparison of two reported inputs",
    receipt:triage.copiedReceipt,
    responseClass:triage.problem,
    metadataState:metadata.state,
    checks:metadata.checks,
    nextSteps:steps.map((code) => ({code, description:stepLabels[code]})),
    causeVerified:false, fixtureAuthorizationVerified:false,
    actualUploadVerified:false, actualPostVerified:false,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 2) throw Error(help);
    const parts = [];
    let size = 0;
    for await (const part of process.stdin) {
      size += part.byteLength;
      if (size > limit) throw Error(help);
      parts.push(part);
    }
    const decoded = new TextDecoder("utf-8", {fatal:true}).decode(Buffer.concat(parts,size));
    const result = crosscheckStagingPhotoReceipt(JSON.parse(decoded));
    console.log(JSON.stringify(result,null,2));
  } catch {
    console.error(help);
    process.exitCode = 1;
  }
}
