import { pathToFileURL } from "node:url";

const STAGING_REF = "vmyxehlsuxkgfebbbzmv";
export const STAGING_ORIGIN = `https://${STAGING_REF}.supabase.co`;
export const SYNTHETIC_EMAIL = "penchant-staging-delete@example.com";

const INVENTORY_KEYS = [
  "listings", "likes", "saves", "profiles", "followsSent", "followsReceived", "blocksCreated",
];
const SAFE_BLOCKERS = [
  "storage_ownership_not_verified",
  "database_dependency_coverage_not_verified",
  "session_and_write_fence_not_verified",
  "auth_deletion_not_enabled",
];
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function isPublicStagingKey(key) {
  if (typeof key !== "string") return false;
  if (/^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(key)) return true;
  const parts = key.split(".");
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) return false;
  try {
    const token = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return token.role === "anon" && token.ref === STAGING_REF;
  } catch {
    return false;
  }
}

export function validatePreviewConfig(env) {
  if (env.PENCHANT_DELETION_PREVIEW_ONLY !== "1") {
    throw new Error("Explicit preview-only acknowledgement is required.");
  }
  if (![STAGING_ORIGIN, STAGING_ORIGIN + "/"].includes(env.PENCHANT_STAGING_SUPABASE_URL)) {
    throw new Error("Only the designated staging URL is permitted.");
  }
  if (env.PENCHANT_STAGING_DELETE_EMAIL !== SYNTHETIC_EMAIL ||
      !uuidPattern.test(env.PENCHANT_STAGING_DELETE_USER_ID ?? "")) {
    throw new Error("The reserved synthetic account and its expected UUID are required.");
  }
  if (!isPublicStagingKey(env.PENCHANT_STAGING_SUPABASE_ANON_KEY)) {
    throw new Error("Use the staging publishable or legacy anon key, never an admin credential.");
  }
  if (typeof env.PENCHANT_STAGING_DELETE_PASSWORD !== "string" || !env.PENCHANT_STAGING_DELETE_PASSWORD) {
    throw new Error("The synthetic account password must be supplied privately.");
  }
  return {
    key: env.PENCHANT_STAGING_SUPABASE_ANON_KEY,
    expectedUserId: env.PENCHANT_STAGING_DELETE_USER_ID,
    password: env.PENCHANT_STAGING_DELETE_PASSWORD,
  };
}

async function postJson(fetchImpl, path, label, key, body, accessToken) {
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let response;
  try {
    response = await fetchImpl(new URL(path, STAGING_ORIGIN), {
      method: "POST", headers, body: JSON.stringify(body),
      redirect: "error", signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new Error(`${label} could not be verified. No retry was sent.`);
  }
  if (response.status !== 200) {
    throw new Error(`${label} did not return HTTP 200. No retry was sent.`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error(`${label} did not return the expected JSON. No retry was sent.`);
  }
}

function checkPreviewReply(reply) {
  // Only accept the current read-only contract. Never promote "preview"
  // evidence to successful deletion or readiness to delete.
  if (reply?.mode !== "preview" || reply.deleted !== false || reply.ready !== false ||
      !Array.isArray(reply.blockers) ||
      !SAFE_BLOCKERS.every((blocker) => reply.blockers.includes(blocker)) ||
      typeof reply.inventory !== "object" || !reply.inventory) {
    throw new Error("Preview response did not verify the blocked, non-deleting contract.");
  }

  const inventory = Object.fromEntries(INVENTORY_KEYS.map((name) => {
    const cell = reply.inventory[name];
    if (cell?.status === "unknown" && cell.count === undefined) {
      return [name, { status: "unknown" }];
    }
    if (cell?.status === "visible_only" && Number.isSafeInteger(cell.count) && cell.count >= 0) {
      return [name, { status: "visible_only", count: cell.count }];
    }
    throw new Error("Preview inventory lacked the expected visible-only/unknown shape.");
  }));

  return { mode: "preview", deleted: false, ready: false, blockers: [...SAFE_BLOCKERS], inventory };
}

export async function runStagingDeletionPreview(env, fetchImpl = fetch) {
  const { key, expectedUserId, password } = validatePreviewConfig(env);
  const session = await postJson(fetchImpl, "/auth/v1/token?grant_type=password",
    "Synthetic sign-in", key, { email: SYNTHETIC_EMAIL, password });
  if (session?.user?.id !== expectedUserId || session.user.email !== SYNTHETIC_EMAIL ||
      typeof session.user.email_confirmed_at !== "string" || !Number.isFinite(Date.parse(session.user.email_confirmed_at)) ||
      typeof session.access_token !== "string" || !session.access_token ||
      /\s/.test(session.access_token)) {
    throw new Error("The sign-in did not verify the designated, email-confirmed synthetic account.");
  }

  const reply = await postJson(fetchImpl, "/functions/v1/delete-account",
    "Read-only staging preview", key, { confirmation: "DELETE", mode: "preview" }, session.access_token);
  return checkPreviewReply(reply);
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  if (argv.length === 0 || (argv.length === 1 && argv[0] === "--plan")) {
    console.log("Plan only. No credentials read and no requests sent.");
    console.log(`Future approved run: ${STAGING_ORIGIN}, reserved synthetic account, read-only preview only.`);
    return;
  }
  if (argv.length !== 1 || argv[0] !== "--run-preview") {
    throw new Error("Use --plan or explicitly --run-preview. No deletion operation is supported.");
  }
  const preview = await runStagingDeletionPreview(env);
  console.log(JSON.stringify(preview, null, 2));
  console.log("Preview only: no deletion confirmed, and deletion remains blocked.");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Preview could not be verified.");
    process.exitCode = 1;
  });
}
