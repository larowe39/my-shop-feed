import { pathToFileURL } from "node:url";

const stages = new Set(["prepare", "catalog", "photo", "insert", "saved", "moderation-row", "review", "refresh"]);
const phases = new Set(["read", "storage"]);
const fields = new Set(["stage", "phase", "status", "sqlstate"]);
const usage = "Use --stage with optional --phase, --status, or --sqlstate; or pass one copied Staging upload details line on stdin with --copied-staging-details. Do not paste logs, links, keys, or paths.";
const MAX_COPIED_RECEIPT_BYTES = 128;
const copiedDetails = /^Staging photo upload · HTTP ([45][0-9]{2}) · ([0-9]{4}-[0-9]{2}-[0-9]{2}) ([0-9]{2}:[0-9]{2}) UTC · No post attempted(?:\r?\n)?$/u;

function invalid() {
  return Error(usage);
}

export function parsePublishReceiptOptions(args) {
  if (!Array.isArray(args) || args.length % 2 !== 0) throw invalid();
  const parts = {};
  for (let index = 0; index < args.length; index += 2) {
    const [key, value] = args.slice(index, index + 2);
    const field = typeof key === "string" && key.startsWith("--") ? key.slice(2) : "";
    if (!fields.has(field) || Object.hasOwn(parts, field) || typeof value !== "string") throw invalid();
    parts[field] = value;
  }
  return parts;
}

export function planIphonePublishCheck(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
    Object.keys(input).some((field) => !fields.has(field))) throw invalid();
  const { stage, phase, status, sqlstate } = input;
  if (!stages.has(stage) || (phase !== undefined && (stage !== "photo" || !phases.has(phase))) ||
    (status !== undefined && (typeof status !== "string" || !/^[1-5][0-9]{2}$/.test(status))) ||
    (sqlstate !== undefined && (!["insert", "moderation-row"].includes(stage) ||
      typeof sqlstate !== "string" || !/^(22|23|42)[A-Z0-9]{3}$/.test(sqlstate)))) throw invalid();

  const result = (problem, ...nextChecks) => ({
    problem,
    nextChecks,
    actualUploadVerified: false,
    actualPostVerified: false,
  });
  if (stage === "photo") {
    if (phase === "read") {
      return result("phone-photo-read",
        "Keep the caption and try the disposable JPEG again, or choose a fresh synthetic JPEG from the phone.",
        "This stage does not verify that Storage received any bytes.");
    }
    if (phase !== "storage") {
      return result("photo-stage-unspecified",
        "Keep the draft and get the short read or storage phase before investigating Staging.");
    }
    if (status === "400") {
      return result("storage-rejected-unspecified",
        "A generic 400 does not identify the cause. Compare the short Storage error name with the prepared photo type and the approved Staging bucket metadata.",
        "Use the read-only Stage photo readiness check when appropriate. Do not change bucket access or resubmit the post to guess at a fix.");
    }
    if (status === "401" || status === "403") {
      return result("storage-access-response",
        "Verify the intended Staging publisher is signed in. Have an authorized operator compare the configured Stage-only access with the disposable fixture.",
        "Do not grant access to the app or broaden a bucket based on this receipt.");
    }
    if (status === "413" || status === "415") {
      return result(status === "413" ? "storage-size-response" : "storage-type-response",
        status === "413"
          ? "Compare the prepared JPEG size with the known Staging limit; use a smaller disposable image for a single retest."
          : "Verify the phone prepared a supported JPEG and that the intended Staging bucket accepts it.",
        "Keep the draft. This result does not confirm a post.");
    }
    return result("storage-receipt-unconfirmed",
      "Keep the draft and check the exact Staging Storage result if available. A missing or failed reply cannot say whether the upload completed.",
      "Do not infer that a post was created from an upload receipt.");
  }
  if (stage === "insert") {
    return result(sqlstate ? "post-write-reported" : "post-write-unconfirmed",
      "Keep the draft and check for the original post first. A missing, rejected, or late acknowledgement is not a reason to submit twice.",
      "Do not re-upload or replay until the existing post check is conclusive in the correct Staging account.");
  }
  if (["saved", "moderation-row", "review", "refresh"].includes(stage)) {
    return result("follow-up-after-post-step",
      "Check the existing post and its review or refresh state. Do not create a replacement post because a follow-up failed.",
      "Use the actual confirmation on the phone to decide whether the original save was seen.");
  }
  return result("before-photo-transfer",
    "Keep the photo and caption draft. Check the exact local candidate and the reported preparation or catalog step before inspecting Storage.",
    "The receipt does not confirm an upload or a saved post.");
}

export function interpretCopiedStagingStorageReceipt(line) {
  if (typeof line !== "string" || Buffer.byteLength(line, "utf8") > MAX_COPIED_RECEIPT_BYTES) throw invalid();
  const match = copiedDetails.exec(line);
  if (!match || match[0] !== line) throw invalid();
  const [, status, date, minute] = match;
  const reportedUtcMinute = date + "T" + minute + ":00.000Z";
  const clock = new Date(reportedUtcMinute);
  if (!Number.isFinite(clock.getTime()) || clock.toISOString() !== reportedUtcMinute) throw invalid();
  return {
    ...planIphonePublishCheck({stage:"photo",phase:"storage",status}),
    copiedReceipt: { status:Number(status), utcMinute:reportedUtcMinute, postAttemptReported:false },
  };
}

async function readShortReceipt(stream) {
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    total += chunk.byteLength;
    if (total > MAX_COPIED_RECEIPT_BYTES) throw invalid();
    chunks.push(chunk);
  }
  return new TextDecoder("utf-8", {fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks, total));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    const result = args.length === 1 && args[0] === "--copied-staging-details"
      ? interpretCopiedStagingStorageReceipt(await readShortReceipt(process.stdin))
      : planIphonePublishCheck(parsePublishReceiptOptions(args));
    console.log(JSON.stringify(result, null, 2));
  } catch {
    console.error(usage);
    process.exitCode = 1;
  }
}
