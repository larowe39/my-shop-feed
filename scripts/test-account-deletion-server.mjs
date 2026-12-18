import test from "node:test";
import assert from "node:assert/strict";
import { accountDeletionHandler } from "../supabase/functions/delete-account/handler.mjs";

const id = "e9498623-1398-4380-982d-35fa6c0885f5";
const session = "cdf4bbd2-48d7-49db-8ba7-7b78cc3fe849";
const now = 2000;
const token = (extra = {}) => `header.${Buffer.from(JSON.stringify({
  sub: id, session_id: session, role: "authenticated", exp: now + 500,
  amr: [{ method: "password", timestamp: now - 20 }], ...extra,
})).toString("base64url")}.synthetic`;
const request = (options = {}) => new Request("https://example.invalid/functions/v1/delete-account", {
  method: "POST",
  headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" },
  body: '{"confirmation":"DELETE"}',
  ...options,
});
const handler = (verifyUser = async () => ({ id })) => accountDeletionHandler({ verifyUser, now: () => now });
test("preflight and method checks", async () => {
  assert.equal((await handler()(request({ method: "OPTIONS", body: null }))).status, 204);
  assert.equal((await handler()(request({ method: "GET", body: null }))).status, 405);
});
test("auth is required, and auth errors are not disclosed", async () => {
  assert.equal((await handler()(request({ headers: {} }))).status, 401);
  assert.equal((await handler(async () => null)(request())).status, 401);
  const response = await handler(async () => { throw new Error("internal detail"); })(request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "unavailable" });
});
test("recent password is distinct from fresh issued-at and OTP", async () => {
  for (const method of ["password", "otp"]) {
    const jwt = token({ iat: now, amr: [{ method, timestamp: method === "password" ? now - 301 : now }] });
    assert.equal((await handler()(request({ headers: { authorization: `Bearer ${jwt}` } }))).status, 403);
  }
});
test("exact confirmation with no target ID; bounded JSON", async () => {
  for (const body of ["{}", '{"confirmation":"wrong"}', '{"confirmation":"DELETE","userId":"unused"}', "not json", " ".repeat(257)]) {
    assert.equal((await handler()(request({ body }))).status, 400);
  }
});
test("verified caller and recent password still cannot trigger deletion", async () => {
  const response = await handler(async (rawToken) => {
    assert.equal(rawToken, token());
    return { id };
  })(request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "account_deletion_not_available" });
});
