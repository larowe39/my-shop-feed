import { pathToFileURL } from "node:url";

const STAGE = "https://vmyxehlsuxkgfebbbzmv.supabase.co";
const EMAIL = "penchant-staging-delete@example.com";
// Independently verified staging-only disposable account. Never derive from credentials.
const REGISTERED_FIXTURE_ID = "d7915650-ffbf-4c8c-a7a7-1585f0f5f364";
const PHOTO = "/functions/v1/private-fixture-photo?photo=fixture-listed.png";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const PLAN = "Plan only: verify private/no-store delivery, synthetic global sign-out, old session denial, fresh identical bytes, and cleanup. No requests sent.";

function check(condition, step) {
  if (!condition) throw new Error(step);
}

function validPublicKey(key) {
  if (typeof key !== "string") return false;
  if (/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key)) return true;
  try {
    const segments = key.split(".");
    if (segments.length !== 3 || !segments.every((segment) => /^[A-Za-z0-9_-]+$/.test(segment))) return false;
    const claims = jwtClaims(key);
    return claims.role === "anon" && claims.ref === "vmyxehlsuxkgfebbbzmv";
  } catch {
    return false;
  }
}

const jwtClaims = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
const isFixture = (user, id) => user?.id === id && user.email === EMAIL
  && typeof user.email_confirmed_at === "string" && Number.isFinite(Date.parse(user.email_confirmed_at));

async function readPhoto(response) {
  const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  const cache = response.headers.get("cache-control")?.toLowerCase().split(",").map((value) => value.trim());
  check(response.status === 200 && contentType === "image/png" && cache?.includes("private")
    && cache.includes("no-store") && !cache.includes("public") && response.body, "Private photo response did not meet contract.");
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      check(length <= 4096, "Private photo response exceeded the fixture limit.");
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel();
  }
  const bytes = Buffer.concat(chunks);
  check(bytes.length > PNG.length && bytes.subarray(0, PNG.length).equals(PNG), "Private photo fixture did not match the PNG signature.");
  return bytes;
}

// Transport injection is for tests only; the CLI never points it at an arbitrary host.
export async function runAcceptance({ origin, fixtureId, publicKey, password }, { registeredFixtureId, transport }) {
  check(origin === STAGE && UUID.test(registeredFixtureId) && fixtureId === registeredFixtureId,
    "Staging origin or registered fixture is not configured.");
  check(validPublicKey(publicKey) && typeof password === "string" && password.length > 0,
    "A staging public key and synthetic fixture password are required.");
  const request = async (path, { method = "GET", token, body } = {}) => transport(STAGE + path, {
    method, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
    headers: {
      apikey: publicKey,
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const transient = new Set();
  const seenSessions = new Set();
  let stage = "Initial fixture sign-in failed.";
  let failure;
  let cleanupOk = true;
  const signIn = async () => {
    const response = await request("/auth/v1/token?grant_type=password", {
      method: "POST", body: { email: EMAIL, password },
    });
    check(response.status === 200, stage);
    const data = await response.json();
    check(isFixture(data.user, fixtureId) && typeof data.access_token === "string", stage);
    transient.add(data.access_token);
    const claims = jwtClaims(data.access_token);
    check(claims.sub === fixtureId && claims.role === "authenticated" && UUID.test(claims.session_id) && !seenSessions.has(claims.session_id), stage);
    seenSessions.add(claims.session_id);
    const identity = await request("/auth/v1/user", { token: data.access_token });
    check(identity.status === 200 && isFixture(await identity.json(), fixtureId), stage);
    return data.access_token;
  };
  try {
    const first = await signIn();
    stage = "Independent fixture sign-in failed.";
    const second = await signIn();
    stage = "Active sessions did not receive the same private PNG.";
    const before = await readPhoto(await request(PHOTO, { token: first }));
    const other = await readPhoto(await request(PHOTO, { token: second }));
    check(before.equals(other), stage);
    stage = "Synthetic global sign-out was not confirmed.";
    const logout = await request("/auth/v1/logout?scope=global", { method: "POST", token: first });
    check(logout.status === 204, stage);
    stage = "Gateway did not explicitly deny the previously active fixture session.";
    const denied = await request(PHOTO, { token: second });
    check(denied.status === 401, stage);
    // Keep both in the cleanup set until revocation is independently observed.
    transient.clear();
    await denied.body?.cancel();
    stage = "Fresh fixture sign-in failed.";
    const fresh = await signIn();
    stage = "Fresh session did not receive the same private PNG.";
    const after = await readPhoto(await request(PHOTO, { token: fresh }));
    check(before.equals(after), stage);
  } catch {
    failure = stage;
  } finally {
    for (const token of transient) {
      try {
        const logout = await request("/auth/v1/logout?scope=local", { method: "POST", token });
        if (logout.status !== 204) cleanupOk = false;
      } catch {
        cleanupOk = false;
      }
    }
  }
  check(cleanupOk, failure ? failure + " Transient session cleanup was not confirmed." : "Transient session cleanup was not confirmed.");
  check(!failure, failure);
}

export async function main(args, env, report = console.log) {
  if (args.length === 0 || (args.length === 1 && args[0] === "--plan")) {
    report(PLAN);
    return 0;
  }
  if (args.length !== 1 || args[0] !== "--staging") {
    report("Unknown arguments. Use --plan.");
    return 1;
  }
  if (!REGISTERED_FIXTURE_ID) {
    report("Blocked: the disposable staging fixture is not registered. No requests sent.");
    return 1;
  }
  if (env.PENCHANT_PHOTO_GLOBAL_SIGNOUT_ACK !== "REVOKE-DISPOSABLE-FIXTURE-SESSIONS") {
    report("Blocked: explicit synthetic global sign-out acknowledgement required. No requests sent.");
    return 1;
  }
  try {
    await runAcceptance({
      origin: env.PENCHANT_STAGING_URL, fixtureId: env.PENCHANT_STAGING_PHOTO_FIXTURE_ID,
      publicKey: env.PENCHANT_STAGING_PUBLIC_KEY, password: env.PENCHANT_STAGING_PHOTO_FIXTURE_PASSWORD,
    }, { registeredFixtureId: REGISTERED_FIXTURE_ID, transport: fetch });
    report("Passed: active private photo, revoked-session denial, identical fresh photo, transient session cleanup.");
    return 0;
  } catch (error) {
    report("Not verified: " + error.message);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2), process.env);
}
