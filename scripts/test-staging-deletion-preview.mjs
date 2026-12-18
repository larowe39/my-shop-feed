import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import {
  STAGING_ORIGIN, SYNTHETIC_EMAIL, runStagingDeletionPreview,
} from "./staging/account-deletion-preview.mjs";

const id = "00000000-0000-4000-8000-000000000099";
const token = "fixture-access-token-not-a-real-token";
const inventoryKeys = ["listings", "likes", "saves", "profiles", "followsSent", "followsReceived", "blocksCreated"];
const fixtureEnv = {
  PENCHANT_DELETION_PREVIEW_ONLY: "1",
  PENCHANT_STAGING_SUPABASE_URL: STAGING_ORIGIN,
  PENCHANT_STAGING_SUPABASE_ANON_KEY: "sb_publishable_fixture_key_only",
  PENCHANT_STAGING_DELETE_EMAIL: SYNTHETIC_EMAIL,
  PENCHANT_STAGING_DELETE_USER_ID: id,
  PENCHANT_STAGING_DELETE_PASSWORD: "offline-fixture-password",
};
const fixturePreview = {
  mode: "preview", deleted: false, ready: false,
  blockers: [
    "storage_ownership_not_verified", "database_dependency_coverage_not_verified",
    "session_and_write_fence_not_verified", "auth_deletion_not_enabled",
  ],
  inventory: Object.fromEntries(inventoryKeys.map((name) => [
    name, name === "saves" ? { status: "visible_only", count: 1 } : { status: "unknown" },
  ])),
};

async function useLoopbackFixture(run, { preview = fixturePreview, status = 200, sessionUser = {} } = {}) {
  const calls = [];
  const failed = [];
  const server = createServer(async (request, response) => {
    try {
      assert.equal(request.method, "POST");
      assert.equal(request.headers.apikey, fixtureEnv.PENCHANT_STAGING_SUPABASE_ANON_KEY);
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      let payload;
      let code = 200;
      switch (request.url) {
        case "/auth/v1/token?grant_type=password":
          calls.push("sign-in");
          assert.deepEqual(body, { email: SYNTHETIC_EMAIL, password: fixtureEnv.PENCHANT_STAGING_DELETE_PASSWORD });
          payload = {
            user: { id, email: SYNTHETIC_EMAIL, email_confirmed_at: "2026-01-01T00:00:00.000Z", ...sessionUser },
            access_token: token,
          };
          break;
        case "/functions/v1/delete-account":
          calls.push("preview");
          assert.equal(request.headers.authorization, `Bearer ${token}`);
          assert.deepEqual(body, { confirmation: "DELETE", mode: "preview" });
          payload = preview;
          code = status;
          break;
        default:
          throw new Error("Unexpected fixture endpoint.");
      }
      response.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(payload));
    } catch (error) {
      failed.push(error);
      response.writeHead(500).end();
    }
  });

  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const transport = (url, init) => {
      // Neither this adapter nor its tests can transmit requests to staging.
      assert.equal(url.origin, STAGING_ORIGIN);
      assert.equal(init.redirect, "error");
      return fetch(new URL(url.pathname + url.search, `http://127.0.0.1:${server.address().port}`), init);
    };
    await run(transport, calls);
    assert.deepEqual(failed, []);
  } finally {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
}

test("before network: exact stage, reserved synthetic account, public key, and explicit preview acknowledgement", async () => {
  for (const overrides of [
    { PENCHANT_DELETION_PREVIEW_ONLY: undefined },
    { PENCHANT_STAGING_SUPABASE_URL: "https://other.example.invalid" },
    { PENCHANT_STAGING_SUPABASE_URL: STAGING_ORIGIN + "/functions/v1" },
    { PENCHANT_STAGING_DELETE_EMAIL: "someone-else@example.invalid" },
    { PENCHANT_STAGING_DELETE_USER_ID: "not-a-uuid" },
    { PENCHANT_STAGING_SUPABASE_ANON_KEY: "sb_secret_fixture_admin_only" },
  ]) {
    let attempts = 0;
    await assert.rejects(runStagingDeletionPreview({ ...fixtureEnv, ...overrides }, async () => { attempts++; }));
    assert.equal(attempts, 0);
  }
});

test("actual loopback sign-in and preview return only the non-deleting shape", async () => {
  await useLoopbackFixture(async (transport, calls) => {
    const result = await runStagingDeletionPreview(fixtureEnv, transport);
    assert.deepEqual(result, fixturePreview);
    assert.deepEqual(calls, ["sign-in", "preview"]);
  }, { preview: { ...fixturePreview, extra: "not included in safe output" } });
});

test("no preview when authenticated response does not match the confirmed fixture identity", async () => {
  for (const sessionUser of [{ id: "00000000-0000-4000-8000-000000000088" }, { email_confirmed_at: null }]) {
    await useLoopbackFixture(async (transport, calls) => {
      await assert.rejects(runStagingDeletionPreview(fixtureEnv, transport), /did not verify/);
      assert.deepEqual(calls, ["sign-in"]);
    }, { sessionUser });
  }
});

test("non-success and misleading outcomes fail closed without a second request", async () => {
  for (const scenario of [
    { status: 503 },
    { status: 202, preview: fixturePreview },
    { preview: { ...fixturePreview, deleted: true } },
    { preview: { ...fixturePreview, ready: true } },
    { preview: { ...fixturePreview, inventory: { ...fixturePreview.inventory, saves: { status: "visible_only", count: -1 } } } },
  ]) {
    await useLoopbackFixture(async (transport, calls) => {
      await assert.rejects(runStagingDeletionPreview(fixtureEnv, transport), /did not|lacked/);
      assert.deepEqual(calls, ["sign-in", "preview"]);
    }, scenario);
  }
});
