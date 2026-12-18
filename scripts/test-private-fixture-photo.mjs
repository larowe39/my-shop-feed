import assert from "node:assert/strict";
import { test } from "node:test";
import { privateFixturePhotoHandler, STAGE, BUCKET } from "../supabase/functions/private-fixture-photo/handler.mjs";

const id = "cab528a7-4294-4fb6-92d2-e8ae53f689a6";
const session = "9a25a5c7-f311-47e0-a98e-2c299ad95975";
const time = 2000;
const jwt = `synthetic.${Buffer.from(JSON.stringify({
  sub: id, session_id: session, role: "authenticated", exp: time + 60,
})).toString("base64url")}.fixture`;
const photo = "fixture-listed.png";
const fixture = { id, email: "penchant-staging-delete@example.com", email_confirmed_at: "confirmed synthetic" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDSsAAAAASUVORK5CYII=", "base64");
const url = `${STAGE}/functions/v1/private-fixture-photo?photo=${photo}`;
const config = {
  projectUrl: STAGE, enabled: "1", fixtureUserId: id,
  anonKey: "fake-public-key", serviceRoleKey: "fake-server-key", now: () => time,
};
const request = (name = url, options = {}) => new Request(name, {
  headers: { Authorization: `Bearer ${jwt}` }, ...options,
});
const positive = () => Response.json(fixture);
const object = (value = png, mime = "image/png") => new Response(value, {
  headers: { "content-type": mime, "cache-control": "public, max-age=3600" },
});
const forbidden = () => new Response(null, { status: 403 });

test("serves only the approved fixture bytes, via two online Auth checks and one scoped read", async () => {
  const paths = [];
  const handle = privateFixturePhotoHandler({ ...config, fetchImpl: (target, options) => {
    const path = target.pathname;
    paths.push(path);
    assert.equal(target.origin, STAGE);
    assert.equal(options.method, "GET");
    assert.equal(options.redirect, "error");
    assert.equal(options.cache, "no-store");
    if (path === "/auth/v1/user") {
      assert.equal(options.headers.Authorization, `Bearer ${jwt}`);
      assert.equal(options.headers.apikey, config.anonKey);
      return positive();
    }
    assert.equal(path, `/storage/v1/object/authenticated/${BUCKET}/${id}/${photo}`);
    assert.equal(options.headers.Authorization, "Bearer fake-server-key");
    assert.equal(options.headers.apikey, config.serviceRoleKey);
    return object();
  } });
  const res = await handle(request());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.equal(res.headers.get("location"), null);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), png);
  assert.deepEqual(paths, ["/auth/v1/user", `/storage/v1/object/authenticated/${BUCKET}/${id}/${photo}`, "/auth/v1/user"]);
});

test("disabled, outside stage, unauthenticated, or not an exact fixture: no network access", async () => {
  const never = () => assert.fail("unexpected upstream call");
  for (const settings of [{ enabled: "true" }, { projectUrl: "https://not-stage.example" }, { fixtureUserId: "" }, { serviceRoleKey: "" }]) {
    assert.equal((await privateFixturePhotoHandler({ ...config, ...settings, fetchImpl: never })(request())).status, 503);
  }
  const handle = privateFixturePhotoHandler({ ...config, fetchImpl: never });
  assert.equal((await handle(request(url, { headers: {} }))).status, 401);
  assert.equal((await handle(request(url, { method: "HEAD" }))).status, 405);
  for (const query of ["photo=other.png", "photo=fixture-listed.png&user=fixture", "photo=fixture-listed.png&photo=fixture-listed.png"]) {
    assert.equal((await handle(request(url.split("?")[0] + "?" + query))).status, 400);
  }
});

test("revoked Auth and non-fixture accounts are rejected before Storage", async () => {
  for (const [auth, expected] of [[forbidden, 401], [() => Response.json({ ...fixture, email: "other@example.com" }), 403]]) {
    let reads = 0;
    const handle = privateFixturePhotoHandler({ ...config, fetchImpl: (target) => {
      if (target.pathname !== "/auth/v1/user") reads += 1;
      return auth();
    } });
    assert.equal((await handle(request())).status, expected);
    assert.equal(reads, 0);
  }
});

test("revocation mid-fetch leads to an empty non-cacheable response", async () => {
  let authCalls = 0;
  const handle = privateFixturePhotoHandler({ ...config, fetchImpl: (target) =>
    target.pathname === "/auth/v1/user" ? (++authCalls === 1 ? positive() : forbidden()) : object() });
  const res = await handle(request());
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.equal(await res.text(), "");
});

test("missing, wrong-format, oversized, and redirect Storage responses never expose bytes", async () => {
  for (const [result, expected] of [
    [() => new Response(null, { status: 404 }), 404],
    [() => object(png, "text/plain"), 503],
    [() => object(new Uint8Array(4097)), 503],
    [() => new Response(null, { status: 302, headers: { Location: "https://not-stage.example/" } }), 503],
  ]) {
    const handle = privateFixturePhotoHandler({ ...config, fetchImpl: (target) =>
      target.pathname === "/auth/v1/user" ? positive() : result() });
    const res = await handle(request());
    assert.equal(res.status, expected);
    assert.equal(res.headers.get("location"), null);
    assert.equal(await res.text(), "");
  }
});
