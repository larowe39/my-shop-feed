import { pathToFileURL } from "node:url";

const booleanFields = [
  "bucket_exists", "bucket_is_private", "bucket_allows_jpeg", "storage_rls_enabled",
  "authenticated_storage_insert_grant", "expected_fixture_insert_policy_present",
  "expected_fixture_scope_policy_present",
];
const fields = new Set([...booleanFields, "bucket_max_bytes"]);

function positiveCount(value) {
  const number = typeof value === "number" ? value
    : typeof value === "string" && /^[1-9]\d{0,14}$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function metadataRow(input) {
  const row = Array.isArray(input) && input.length === 1 ? input[0] : input;
  if (!row || typeof row !== "object" || Array.isArray(row) ||
      Object.keys(row).length !== fields.size || Object.keys(row).some((field) => !fields.has(field)) ||
      booleanFields.some((field) => typeof row[field] !== "boolean" && row[field] !== null)) {
    throw new Error("Provide exactly the one metadata row from the Stage photo readiness SQL.");
  }
  const limit = positiveCount(row.bucket_max_bytes);
  if (row.bucket_max_bytes !== null && limit === null) throw new Error("The reported bucket byte limit is not valid.");
  return { row, limit };
}

export function describeStagingPhotoReadiness(input, preparedBytes) {
  const { row, limit } = metadataRow(input);
  const prepared = positiveCount(preparedBytes);
  if (preparedBytes !== undefined && prepared === null) throw new Error("Prepared photo size must be a positive byte count.");
  const checks = [];
  const add = (code, value) => checks.push({ code, state: value === true ? "present" : value === false ? "review" : "unknown" });
  add("product-image-bucket", row.bucket_exists);
  if (row.bucket_exists) {
    add("expected-private-bucket", row.bucket_is_private);
    add("jpeg-allowed", row.bucket_allows_jpeg);
    add("bucket-size-limit", limit === null ? null : true);
    if (prepared !== null) add("prepared-photo-fits-known-bucket-limit", limit === null ? null : prepared <= limit);
  }
  add("storage-row-policies-enabled", row.storage_rls_enabled);
  add("signed-in-insert-grant-present", row.authenticated_storage_insert_grant);
  add("expected-stage-insert-policy-present", row.expected_fixture_insert_policy_present);
  add("expected-stage-scope-policy-present", row.expected_fixture_scope_policy_present);
  const state = checks.some((check) => check.state === "review") ? "needs-review"
    : checks.some((check) => check.state === "unknown") ? "incomplete" : "configured";
  return {
    state, checks, bucketMaxBytes: row.bucket_exists ? limit : null, preparedBytes: prepared,
    fixtureAuthorizationVerified: false, actualUploadVerified: false,
  };
}

async function run() {
  const [flag, value, ...extra] = process.argv.slice(2);
  if (extra.length || (flag && (flag !== "--prepared-bytes" || !value))) {
    throw new Error("Use: node scripts/interpret-staging-photo-readiness.mjs [--prepared-bytes COUNT]");
  }
  const chunks = [];
  let total = 0;
  for await (const part of process.stdin) {
    total += part.length;
    if (total > 16_384) throw new Error("Provide only the exported metadata row, not logs or a larger file.");
    chunks.push(part);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("Input was not the Stage photo readiness JSON row.");
  }
  console.log(JSON.stringify(describeStagingPhotoReadiness(data, value), null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
