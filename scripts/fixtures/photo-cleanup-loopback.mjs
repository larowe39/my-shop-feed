import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { createClient } from "@supabase/supabase-js";
import { PHOTO_FIXTURE_BUCKET, PHOTO_NAMES, buildPhotoCleanupPlan } from "../staging/photo-cleanup-plan.mjs";

const ownerId = "00000000-0000-4000-8000-000000000071";
const controlId = "00000000-0000-4000-8000-000000000072";
const apiKey = "offline-storage-synthetic-only";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==",
  "base64",
);
const actors = new Map([
  ["Bearer offline-owner-photo-fixture", ownerId],
  ["Bearer offline-control-photo-fixture", controlId],
]);

const objectRoute = `/storage/v1/object/${PHOTO_FIXTURE_BUCKET}`;
const listRoute = `/storage/v1/object/list/${PHOTO_FIXTURE_BUCKET}`;
const sendJson = (response, status, body) => response
  .writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));

async function bytes(request) {
  const parts = [];
  for await (const part of request) parts.push(part);
  return Buffer.concat(parts);
}

function clientFor(origin, authorization) {
  const local = new URL(origin);
  if (local.protocol !== "http:" || local.hostname !== "127.0.0.1" ||
      !local.port || local.pathname !== "/" || local.search || local.hash) {
    throw new Error("The photo cleanup test transport must be a fresh loopback server.");
  }

  return createClient(local.origin, apiKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      headers: { Authorization: authorization },
      fetch(input, options) {
        const resolved = new URL(typeof input === "object" && "url" in input ? input.url : input);
        if (resolved.origin !== local.origin || !resolved.pathname.startsWith("/storage/v1/")) {
          throw new Error("The photo fixture blocked an unexpected network destination.");
        }
        return fetch(input, { ...options, redirect: "error", signal: AbortSignal.timeout(5_000) });
      },
    },
  }).storage.from(PHOTO_FIXTURE_BUCKET);
}

async function assertNames(storage, id, expected, label) {
  const { data, error } = await storage.list(id, { limit: 3 });
  if (error || !Array.isArray(data)) throw new Error(`${label} photo inventory could not be verified.`);
  assert.deepEqual(data.map(({ name }) => name).sort(), [...expected].sort(), `${label} photo inventory did not match.`);
}

async function assertOriginalBytes(storage, paths) {
  for (const path of paths) {
    const { data, error } = await storage.download(path);
    if (error || !data) throw new Error("A known fixture photo could not be verified.");
    assert.deepEqual(Buffer.from(await data.arrayBuffer()), png, "Fixture photo bytes changed.");
  }
}

export async function exerciseLoopbackPhotoCleanup({
  scenario = "success", record = { removeRequests: 0 },
} = {}) {
  if (!["success", "partial", "inventory_failed", "control_missing"].includes(scenario)) {
    throw new Error("Unknown loopback photo scenario.");
  }
  const { owner, control } = buildPhotoCleanupPlan({ ownerId, controlId });
  const objects = new Map();
  const unexpected = [];
  let uploads = 0;

  const server = createServer(async (request, response) => {
    try {
      assert.equal(request.headers.apikey, apiKey);
      const actor = actors.get(request.headers.authorization);
      assert.ok(actor, "Only synthetic actors may call the fixture.");
      const pathname = new URL(request.url, "http://127.0.0.1").pathname;

      if (request.method === "POST" && pathname === listRoute) {
        const query = JSON.parse((await bytes(request)).toString());
        assert.equal(query.prefix, actor);
        assert.equal(query.limit, 3);
        if (scenario === "inventory_failed" && record.removeRequests > 0 && actor === owner.id) {
          return sendJson(response, 503, { message: "Fixture inventory unavailable." });
        }
        const files = PHOTO_NAMES.filter((name) => objects.has(`${actor}/${name}`));
        return sendJson(response, 200, files.map((name) => ({ name })));
      }

      if (request.method === "DELETE" && pathname === objectRoute) {
        record.removeRequests++;
        assert.equal(actor, owner.id, "The control actor never issues a removal.");
        const intent = JSON.parse((await bytes(request)).toString());
        assert.deepEqual(intent, { prefixes: owner.paths });
        const requested = scenario === "partial" ? owner.paths.slice(0, 1) : owner.paths;
        for (const path of requested) assert.equal(objects.delete(path), true);
        if (scenario === "control_missing") objects.delete(control.paths[0]);
        // The backend may acknowledge 200 even when verification later shows
        // partial completion. The client must not use status alone as proof.
        return sendJson(response, 200, requested.map((name) => ({ name })));
      }

      assert.ok(pathname.startsWith(objectRoute + "/"), "Unexpected storage fixture path.");
      const path = pathname.slice(objectRoute.length + 1);
      assert.ok(PHOTO_NAMES.some((name) => path === `${actor}/${name}`), "Path is not this actor's exact fixture.");
      if (request.method === "POST") {
        assert.equal(request.headers["content-type"], "image/png");
        assert.equal(request.headers["x-upsert"], "false");
        assert.equal(objects.has(path), false);
        const image = await bytes(request);
        assert.ok(image.length > 0 && image.length <= 4096);
        assert.deepEqual(image, png);
        objects.set(path, image);
        uploads++;
        return sendJson(response, 200, { Key: `${PHOTO_FIXTURE_BUCKET}/${path}`, Id: `fixture-${uploads}` });
      }
      if (request.method === "GET") {
        const content = objects.get(path);
        if (!content) return sendJson(response, 404, { statusCode: "404", message: "Fixture photo not found." });
        response.writeHead(200, { "Content-Type": "image/png" }).end(content);
        return;
      }
      throw new Error("Unexpected storage fixture action.");
    } catch (error) {
      unexpected.push(error);
      sendJson(response, 500, { message: "Unexpected loopback request." });
    }
  });

  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = `http://127.0.0.1:${server.address().port}`;
    const ownerStorage = clientFor(origin, "Bearer offline-owner-photo-fixture");
    const controlStorage = clientFor(origin, "Bearer offline-control-photo-fixture");

    for (const [storage, target] of [[ownerStorage, owner], [controlStorage, control]]) {
      await assertNames(storage, target.id, [], "Initial");
      for (const path of target.paths) {
        const { data, error } = await storage.upload(path, png, { contentType: "image/png", upsert: false });
        if (error || data?.path !== path) throw new Error("A synthetic photo could not be seeded in the loopback fixture.");
      }
      await assertNames(storage, target.id, PHOTO_NAMES, "Seeded");
      await assertOriginalBytes(storage, target.paths);
    }

    const { data, error } = await ownerStorage.remove(owner.paths);
    if (error || !Array.isArray(data)) throw new Error("Photo removal was not acknowledged by the loopback fixture.");
    await assertNames(ownerStorage, owner.id, [], "Target");
    for (const path of owner.paths) {
      const { data: remaining, error: missing } = await ownerStorage.download(path);
      assert.equal(remaining, null, "An owner fixture photo still exists.");
      // Storage's binary download path wraps non-success responses, keeping
      // the original Response rather than exposing a top-level status.
      const status = missing?.originalError instanceof Response ? missing.originalError.status : missing?.status;
      assert.equal(Number(status), 404, "Photo absence could not be verified.");
    }
    await assertNames(controlStorage, control.id, PHOTO_NAMES, "Control");
    await assertOriginalBytes(controlStorage, control.paths);
    assert.deepEqual(unexpected, []);
    assert.equal(record.removeRequests, 1);
    assert.equal(uploads, 4);
    return { mode: "loopback", ownerPhotosAbsent: 2, controlPhotosUnchanged: 2, stagingTouched: false };
  } finally {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
}
