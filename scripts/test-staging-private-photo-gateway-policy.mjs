import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";

const gatewayBucket = "penchant-private-photo-gateway-fixtures";
const oldBucket = "penchant-photo-cleanup-fixtures";
const owner = "10000000-0000-4000-8000-000000000001";
const control = "10000000-0000-4000-8000-000000000002";
const filename = "fixture-listed.png";
const objectPath = `${owner}/${filename}`;
const currentToken = "offline-current-fixture-session";
const oldToken = "offline-retired-fixture-session";
const anonymousToken = "offline-anon-key";
const png = await readFile(new URL("./fixtures/staging-photo-cleanup/fixture-listed.png", import.meta.url));
const gatewayPolicy = await readFile(new URL("./staging-private-photo-gateway-policies.sql", import.meta.url), "utf8");
const legacyPolicy = await readFile(new URL("./staging-photo-cleanup-policies.sql", import.meta.url), "utf8");

async function setup(t) {
  const db = new PGlite("memory://");
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema storage;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    insert into auth.users values
      ('${owner}', 'penchant-staging-delete@example.com', now()),
      ('${control}', 'penchant-staging-photo-control@example.com', now());
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table storage.buckets (
      id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
    );
    insert into storage.buckets values
      ('${oldBucket}', '${oldBucket}', false, 4096, array['image/png']),
      ('${gatewayBucket}', '${gatewayBucket}', true, 4096, array['image/png']);
    create table storage.objects (
      bucket_id text not null, name text not null, owner_id text, primary key(bucket_id,name)
    );
    alter table storage.objects enable row level security;
    alter table storage.buckets enable row level security;
    grant usage on schema auth, storage to anon, authenticated, service_role;
    grant select, insert, update, delete on storage.objects, storage.buckets to anon, authenticated, service_role;
    -- A permissive pre-existing policy still cannot widen a restrictive bucket policy.
    create policy unrelated_app_objects on storage.objects for all to public using (true) with check (true);
    create policy unrelated_app_buckets on storage.buckets for all to public using (true) with check (true);
  `);
  await db.exec(legacyPolicy
    .replace("REPLACE_WITH_STAGING_ACK", "PENCHANT-PHOTO-FIXTURES:vmyxehlsuxkgfebbbzmv")
    .replace("REPLACE_WITH_OWNER_UUID", owner).replace("REPLACE_WITH_CONTROL_UUID", control));

  const configure = gatewayPolicy
    .replace("REPLACE_WITH_STAGING_ACK", "PENCHANT-PRIVATE-PHOTO-GATEWAY:vmyxehlsuxkgfebbbzmv")
    .replace("REPLACE_WITH_OWNER_UUID", owner);
  await assert.rejects(db.exec(gatewayPolicy), /Missing explicit staging confirmation/);
  await db.exec("rollback");
  await assert.rejects(db.exec(configure), /dedicated private PNG-only/);
  await db.exec(`rollback; update storage.buckets set public=false where id='${gatewayBucket}';`);
  await db.query("insert into storage.objects values ($1, $2, $3)", [gatewayBucket, objectPath, owner]);
  await assert.rejects(db.exec(configure), /must be empty/);
  await db.exec(`rollback; delete from storage.objects where bucket_id='${gatewayBucket}';`);

  await db.exec(configure);
  // The trusted owner-seeding side remains outside any client permissions.
  await db.exec("set role service_role");
  try {
    await db.query("insert into storage.objects values ($1, $2, $3), ($4, $5, $6)", [
      gatewayBucket, objectPath, owner, oldBucket, objectPath, owner,
    ]);
  } finally {
    await db.exec("reset role");
  }
  return db;
}

async function asActor(db, actor, use) {
  assert.ok(["anon", "authenticated", "service_role"].includes(actor));
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${actor}`);
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [
      actor === "authenticated" ? owner : "",
    ]);
    return use(tx);
  });
}

const findObject = (db, actor, bucket, path) => asActor(db, actor, (tx) =>
  tx.query("select name from storage.objects where bucket_id = $1 and name = $2", [bucket, path]),
);

function sendJson(response, status, body) {
  return response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}

test("gateway fixture policies deny direct metadata and mutations but preserve legacy fixture reads", async (t) => {
  const db = await setup(t);
  for (const actor of ["anon", "authenticated"]) {
    assert.deepEqual((await findObject(db, actor, gatewayBucket, objectPath)).rows, []);
    assert.deepEqual((await asActor(db, actor, (tx) =>
      tx.query("select id from storage.buckets where id=$1", [gatewayBucket]))).rows, []);
    assert.deepEqual((await asActor(db, actor, (tx) =>
      tx.query("update storage.buckets set public=true where id=$1 returning id", [gatewayBucket]))).rows, []);
    assert.deepEqual((await asActor(db, actor, (tx) =>
      tx.query("delete from storage.objects where bucket_id=$1 returning name", [gatewayBucket]))).rows, []);
    await assert.rejects(asActor(db, actor, (tx) =>
      tx.query("insert into storage.objects values ($1,$2,$3)", [gatewayBucket, `${owner}/fixture-orphan.png`, owner])),
    /row-level security/);
  }
  assert.deepEqual((await findObject(db, "authenticated", oldBucket, objectPath)).rows, [{ name: objectPath }]);
  assert.deepEqual((await findObject(db, "service_role", gatewayBucket, objectPath)).rows, [{ name: objectPath }]);
});

test("SDK direct download/signing are denied; an active mock gateway guard enables the exact server read", async (t) => {
  const db = await setup(t);
  let privilegedReads = 0;
  const unexpected = [];
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      const token = /^Bearer (.*)$/.exec(request.headers.authorization ?? "")?.[1];
      const actor = token === currentToken || token === oldToken ? "authenticated" : "anon";
      if (request.method === "GET" && url.pathname === "/functions/v1/private-fixture-photo") {
        assert.equal(url.searchParams.get("photo"), filename);
        // Mock only. The deployed gateway must separately verify live Auth.
        if (token !== currentToken) return sendJson(response, 401, { error: "not_active" });
        privilegedReads++;
        const result = await findObject(db, "service_role", gatewayBucket, objectPath);
        if (!result.rows.length) return sendJson(response, 404, { error: "not_found" });
        return response.writeHead(200, { "content-type": "image/png", "cache-control": "private, no-store" }).end(png);
      }

      const match = /^\/storage\/v1\/object\/(sign\/)?([^/]+)\/(.+)$/.exec(url.pathname);
      assert.ok(match, "Unexpected fixture path.");
      const [, signing, bucket, path] = match;
      assert.ok([gatewayBucket, oldBucket].includes(bucket));
      assert.equal(path, objectPath);
      assert.equal(request.method, signing ? "POST" : "GET");
      // Both operations require a row visible to the caller in the fixture policy.
      const result = await findObject(db, actor, bucket, path);
      if (!result.rows.length) return sendJson(response, 404, { statusCode: "404", message: "Fixture photo unavailable." });
      if (signing) return sendJson(response, 200, { signedURL: "/synthetic-proof-only" });
      return response.writeHead(200, { "content-type": "image/png" }).end(png);
    } catch (error) {
      unexpected.push(error);
      return sendJson(response, 500, { error: "fixture" });
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    return new Promise((done) => server.close(done));
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const restrictedFetch = (input, options) => {
    const target = new URL(typeof input === "object" && "url" in input ? input.url : input);
    assert.equal(target.origin, origin);
    return fetch(input, { ...options, redirect: "error", signal: AbortSignal.timeout(5000) });
  };
  for (const token of [anonymousToken, currentToken, oldToken]) {
    const storage = createClient(origin, anonymousToken, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: restrictedFetch, headers: { Authorization: `Bearer ${token}` } },
    }).storage;
    const direct = await storage.from(gatewayBucket).download(objectPath);
    assert.equal(direct.data, null);
    assert.ok(direct.error);
    const signing = await storage.from(gatewayBucket).createSignedUrl(objectPath, 30);
    assert.equal(signing.data, null);
    assert.equal(Number(signing.error?.status), 404);

    if (token === currentToken) {
      const legacy = await storage.from(oldBucket).download(objectPath);
      assert.equal(legacy.error, null);
      assert.deepEqual(Buffer.from(await legacy.data.arrayBuffer()), png);
    }
  }

  const gateway = (token) => restrictedFetch(`${origin}/functions/v1/private-fixture-photo?photo=${filename}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal((await gateway(oldToken)).status, 401);
  assert.equal((await gateway(anonymousToken)).status, 401);
  assert.equal(privilegedReads, 0);
  const active = await gateway(currentToken);
  assert.equal(active.status, 200);
  assert.equal(active.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await active.arrayBuffer()), png);
  assert.equal(privilegedReads, 1);
  assert.deepEqual(unexpected, []);
});
