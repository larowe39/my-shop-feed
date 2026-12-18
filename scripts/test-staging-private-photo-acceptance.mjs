import assert from "node:assert/strict";
import { test } from "node:test";
import { main, runAcceptance } from "./staging/private-photo-acceptance.mjs";
import { BUCKET, STAGE, privateFixturePhotoHandler } from "../supabase/functions/private-fixture-photo/handler.mjs";

const fixtureId = "d7915650-ffbf-4c8c-a7a7-1585f0f5f364";
const user = { id: fixtureId, email: "penchant-staging-delete@example.com", email_confirmed_at: "2026-12-01T00:00:00Z" };
const publicKey = "sb_publishable_" + "p".repeat(32);
const password = "offline-test-password";
const options = { origin: STAGE, fixtureId, publicKey, password };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aV8AAAAASUVORK5CYII=", "base64");
const b64 = (claims) => Buffer.from(JSON.stringify(claims)).toString("base64url");
const photo = "/functions/v1/private-fixture-photo?photo=fixture-listed.png";
const exactStorage = "/storage/v1/object/authenticated/" + BUCKET + "/" + fixtureId + "/fixture-listed.png";

function fixture({ signOutDoesNotRevoke = false, freshChanges = false, cleanupFails = false, confirmed = true } = {}) {
  const active = new Set();
  const appCalls = [];
  const storageCalls = [];
  let signIns = 0;
  const handler = privateFixturePhotoHandler({
    projectUrl: STAGE, enabled: "1", fixtureUserId: fixtureId, anonKey: publicKey, serviceRoleKey: "offline-service-role",
    now: () => 1,
    fetchImpl: async (href, init) => {
      assert.equal(new URL(href).origin, STAGE);
      assert.equal(init.method, "GET");
      if (new URL(href).pathname === "/auth/v1/user") {
        return active.has(init.headers.Authorization.slice(7)) ? Response.json(user) : new Response(null, { status: 403 });
      }
      assert.equal(new URL(href).pathname, exactStorage);
      assert.equal(init.headers.Authorization, "Bearer offline-service-role");
      storageCalls.push(exactStorage);
      const bytes = Buffer.from(png);
      if (freshChanges && signIns === 3) bytes[bytes.length - 1] ^= 1;
      return new Response(bytes, { headers: { "Content-Type": "image/png" } });
    },
  });
  const transport = async (href, init) => {
    const url = new URL(href);
    assert.equal(url.origin, STAGE);
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.apikey, publicKey);
    const path = url.pathname + url.search;
    appCalls.push([init.method, path]);
    const token = init.headers.Authorization?.slice(7);
    if (path === "/auth/v1/token?grant_type=password") {
      assert.equal(init.method, "POST");
      assert.deepEqual(JSON.parse(init.body), { email: user.email, password });
      if (!confirmed) return Response.json({ user: { ...user, email_confirmed_at: null }, access_token: "invalid" });
      signIns++;
      const session_id = "00000000-0000-4000-8000-" + String(signIns).padStart(12, "0");
      const access_token = b64({ alg: "HS256" }) + "." + b64({ sub: fixtureId, role: "authenticated", session_id, exp: 5000 }) + ".mock";
      active.add(access_token);
      return Response.json({ user, access_token });
    }
    if (path === "/auth/v1/user") return active.has(token) ? Response.json(user) : new Response(null, { status: 403 });
    if (path === "/auth/v1/logout?scope=global") {
      assert.equal(init.method, "POST");
      assert.ok(active.has(token));
      if (!signOutDoesNotRevoke) active.clear();
      return new Response(null, { status: 204 });
    }
    if (path === "/auth/v1/logout?scope=local") {
      assert.equal(init.method, "POST");
      if (cleanupFails) return new Response(null, { status: 503 });
      active.delete(token);
      return new Response(null, { status: 204 });
    }
    assert.equal(path, photo);
    return handler(new Request(href, init));
  };
  return { transport, registeredFixtureId: fixtureId, appCalls, storageCalls, active };
}

test("default is plan-only, hosted mode needs explicit acknowledgement", async () => {
  const messages = [];
  assert.equal(await main([], {}, (line) => messages.push(line)), 0);
  assert.match(messages.at(-1), /No requests sent/);
  assert.equal(await main(["--staging"], {}, (line) => messages.push(line)), 1);
  assert.match(messages.at(-1), /acknowledgement required/);
});

test("identity, target and public key fail closed before any request", async () => {
  const offline = fixture();
  for (const bad of [
    { origin: STAGE + "/" }, { origin: "https://example.com" }, { fixtureId: "REPLACE_ME" },
    { fixtureId: "11000000-0000-4000-8000-000000000000" }, { publicKey: "sb_secret_example" },
    { publicKey: b64({ alg: "HS256" }) + "." + b64({ role: "service_role", ref: "vmyxehlsuxkgfebbbzmv" }) + ".mock" },
  ]) await assert.rejects(runAcceptance({ ...options, ...bad }, offline));
  await assert.rejects(runAcceptance(options, { ...offline, registeredFixtureId: null }));
  assert.equal(offline.appCalls.length, 0);
});

test("actual gateway handler returns same no-store fixture, denies retired session, cleans fresh session", async () => {
  const offline = fixture();
  await runAcceptance(options, offline);
  assert.equal(offline.active.size, 0);
  assert.equal(offline.storageCalls.length, 3);
  assert.deepEqual(offline.appCalls.filter(([, path]) => path.includes("/logout")), [
    ["POST", "/auth/v1/logout?scope=global"],
    ["POST", "/auth/v1/logout?scope=local"],
  ]);
});

test("global logout reporting success without session revocation cannot pass", async () => {
  await assert.rejects(runAcceptance(options, fixture({ signOutDoesNotRevoke: true })), /did not explicitly deny/);
});

test("unknown identity, fresh bytes changing or failed cleanup cannot pass", async () => {
  const offline = fixture({ confirmed: false });
  await assert.rejects(runAcceptance(options, offline), /Initial fixture sign-in failed/);
  assert.deepEqual(offline.appCalls, [["POST", "/auth/v1/token?grant_type=password"]]);
  await assert.rejects(runAcceptance(options, fixture({ freshChanges: true })), /Fresh session did not receive the same/);
  await assert.rejects(runAcceptance(options, fixture({ cleanupFails: true })), /cleanup was not confirmed/);
});
