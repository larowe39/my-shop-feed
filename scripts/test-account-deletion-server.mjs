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

import { stagingPreviewConfig, STAGING_ORIGIN, STAGING_CALLER } from "../supabase/functions/delete-account/staging-preview.mjs";

const previewBody = '{"confirmation":"DELETE","mode":"preview"}';
const verifiedFixture = { id, email: STAGING_CALLER, email_confirmed_at: "2026-12-18T14:00:00Z" };
const previewSetup = (overrides = {}) => ({
  projectUrl: STAGING_ORIGIN, enabled: "1", expectedUserId: id, ...overrides,
});
const previewHandler = (stagingPreview, user = verifiedFixture) =>
  accountDeletionHandler({ stagingPreview, now: () => now, verifyUser: async () => user });

test("preview requires exact server stage, explicit flag and confirmed fixture identity", async () => {
  const config = previewSetup({ readInventory: () => assert.fail("inventory called unexpectedly") });
  for (const [setup, account] of [
    [null, verifiedFixture],
    [{ ...config, projectUrl: "https://other.example" }, verifiedFixture],
    [{ ...config, enabled: "true" }, verifiedFixture],
    [{ ...config, expectedUserId: "unexpected" }, verifiedFixture],
    [config, { ...verifiedFixture, email_confirmed_at: null }],
    [config, { ...verifiedFixture, email: "other@example.com" }],
  ]) {
    assert.equal((await previewHandler(setup, account)(request({ body: previewBody }))).status, 503);
  }
});

test("preview uses only stage HEAD inventory scoped to verified caller, and cannot mark deletion ready", async () => {
  const visited = [];
  const config = stagingPreviewConfig(previewSetup({
    anonKey: "redacted-fake",
    fetchImpl: async (url, options) => {
      visited.push(url.pathname);
      assert.equal(url.origin, STAGING_ORIGIN);
      assert.equal(options.method, "HEAD");
      assert.equal(options.redirect, "error");
      assert.equal(options.headers.Authorization, `Bearer ${token()}`);
      assert.equal(url.searchParams.get(url.searchParams.get("select")), `eq.${id}`);
      if (url.pathname.endsWith("/seller_blocks")) return new Response(null, { status: 403 });
      if (url.pathname.endsWith("/product_likes")) {
        return new Response(null, { status: 200, headers: { "content-range": "*/0" } });
      }
      return new Response(null, { status: 206, headers: { "content-range": "0-0/2" } });
    },
  }));
  const handle = previewHandler(config);
  assert.equal((await handle(request())).status, 503);
  assert.equal((await handle(request({ body: '{"confirmation":"DELETE","mode":"preview","targetId":"other"}' }))).status, 400);
  assert.deepEqual(visited, []);
  const response = await handle(request({ body: previewBody }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.mode, "preview");
  assert.equal(body.ready, false);
  assert.equal(body.deleted, false);
  assert.ok(body.blockers.includes("storage_ownership_not_verified"));
  assert.deepEqual(body.inventory.likes, { status: "visible_only", count: 0 });
  assert.deepEqual(body.inventory.blocksCreated, { status: "unknown" });
  assert.deepEqual(body.inventory.listings, { status: "visible_only", count: 2 });
  assert.equal(new Set(visited).size, 6); // follows table queried in each direction
  assert.equal(visited.length, 7);
});
