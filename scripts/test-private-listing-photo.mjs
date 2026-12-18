import assert from "node:assert/strict";
import { test } from "node:test";
import { privateListingPhotoHandler, STAGE } from "../supabase/functions/private-listing-photo/handler.mjs";

const owner = "d7915650-ffbf-4c8c-a7a7-1585f0f5f364";
const control = "dce1f651-5498-47e9-8fae-f6c342ba3ec2";
const fixture = { id: owner, email: "penchant-staging-delete@example.com", email_confirmed_at: "confirmed synthetic QA" };
const jwtFor = (id, exp = 5000) => `mock.${Buffer.from(JSON.stringify({
  sub: id, role: "authenticated", exp, session_id: "9a25a5c7-f311-47e0-a98e-2c299ad95975",
})).toString("base64url")}.fixture`;
const path = `${owner}/1766082975123-dc123abc.png`;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDSsAAAAASUVORK5CYII=", "base64");
const config = { projectUrl: STAGE, enabled: "1", anonKey: "mock-public-only", now: () => 2000 };
function req(p = path, options = {}) {
  const url = new URL("/functions/v1/private-listing-photo", STAGE);
  url.searchParams.set("path", p);
  return new Request(url, { headers: { Authorization: `Bearer ${jwtFor(owner)}` }, ...options });
}
const auth = () => Response.json(fixture);
const rejected = () => new Response(null, { status: 403 });
const image = (data = png, mime = "image/png", extra = {}) => new Response(data, {
  headers: { "content-type": mime, "cache-control": "public", ...extra },
});
const handle = (fetchImpl, override = {}) => privateListingPhotoHandler({ ...config, ...override, fetchImpl });

test("both exact fixture IDs can get own PNG via online Auth before/after and the same caller token", async () => {
  for (const [id, email] of [[owner, fixture.email], [control, "penchant-staging-photo-control@example.com"]]) {
    const nowPath = path.replace(owner, id);
    const seen = [];
    const run = handle((url, options) => {
      seen.push(url.pathname);
      assert.equal(url.origin, STAGE);
      assert.equal(options.method, "GET");
      assert.equal(options.redirect, "error");
      assert.equal(options.cache, "no-store");
      assert.deepEqual(options.headers, { apikey: config.anonKey, Authorization: `Bearer ${jwtFor(id)}` });
      return url.pathname === "/auth/v1/user" ? Response.json({ ...fixture, id, email }) : image();
    });
    const res = await run(req(nowPath, { headers: { Authorization: `Bearer ${jwtFor(id)}`, apikey: "ignored-client-value" } }));
    assert.equal(res.status, 200);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), png);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(res.headers.get("content-type"), "image/png");
    assert.equal(res.headers.get("location"), null);
    assert.deepEqual(seen, ["/auth/v1/user", `/storage/v1/object/authenticated/product-images/${nowPath}`, "/auth/v1/user"]);
  }
});

test("server gate, narrow path, inputs and non-credentialed CORS preflight", async () => {
  const forbiddenFetch = () => assert.fail("unexpected upstream access");
  for (const override of [{ enabled: "false" }, { projectUrl: "https://other.example" }, { anonKey: "" }]) {
    assert.equal((await handle(forbiddenFetch, override)(req())).status, 503);
  }
  const run = handle(forbiddenFetch);
  const pre = await run(req(path, { method: "OPTIONS" }));
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "*");
  assert.equal(pre.headers.get("access-control-allow-credentials"), null);
  assert.equal(pre.headers.get("access-control-allow-headers"), "authorization, apikey, x-client-info");
  assert.equal((await run(req(path, { method: "HEAD" }))).status, 405);
  assert.equal((await run(req(path, { headers: {} }))).status, 401);
  for (const p of ["https://outside.example/a.png", `${owner}/manual.png`, path.replace(".png", ".svg")]) {
    assert.equal((await run(req(p))).status, 400);
  }
});

test("revoked, expired and mismatched owner sessions never invoke Storage", async () => {
  for (const [mockAuth, p, token, expected] of [
    [rejected, path, jwtFor(owner), 401],
    [auth, path, jwtFor(owner, 1500), 401],
    [auth, path.replace(owner, control), jwtFor(owner), 403],
    [() => Response.json({ ...fixture, email_confirmed_at: null }), path, jwtFor(owner), 403],
  ]) {
    const seen = [];
    const run = handle((url) => { seen.push(url.pathname); return mockAuth(); });
    const res = await run(req(p, { headers: { Authorization: `Bearer ${token}` } }));
    assert.equal(res.status, expected);
    assert.deepEqual(seen, ["/auth/v1/user"]);
    assert.equal(await res.text(), "");
  }
});

test("session revoked while preparing the response returns no bytes", async () => {
  let checks = 0;
  const run = handle((url) => url.pathname === "/auth/v1/user" ? (++checks === 1 ? auth() : rejected()) : image());
  const res = await run(req());
  assert.equal(res.status, 401);
  assert.equal(await res.text(), "");
  assert.equal(res.headers.get("cache-control"), "private, no-store");
});

test("Storage deny, redirects, incorrect bytes or MIME, and oversized returns are fail-closed", async () => {
  for (const [response, status] of [
    [rejected(), 403],
    [new Response(null, { status: 404 }), 404],
    [Response.redirect("https://not-stage.example/"), 503],
    [image(png, "text/html"), 503],
    [image(new Uint8Array(60)), 503],
    [image(png, "image/png", { "content-length": "8388608" }), 503],
    [image(new Uint8Array(5 * 1024 * 1024 + 1)), 503],
  ]) {
    const res = await handle((url) => url.pathname === "/auth/v1/user" ? auth() : response)(req());
    assert.equal(res.status, status);
    assert.equal(res.headers.get("location"), null);
    assert.equal(await res.text(), "");
  }
});
