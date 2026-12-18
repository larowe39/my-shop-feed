import assert from "node:assert/strict";

export const testerEmail = "tester@example.invalid";
export const testerPassword = "offline-fixture-only";
export const fixtureTitle = "Fixture Trail Pack";
export const fixtureReportDetails = "The listing has repeated text.";
const userId = "00000000-0000-4000-8000-000000000001";
const productId = "00000000-0000-4000-8000-000000000002";
const sellerId = "00000000-0000-4000-8000-000000000003";
export const storePath = "/fixture-store/item?ref=penchant&campaign=smoke";

const user = {
  id: userId,
  aud: "authenticated",
  role: "authenticated",
  email: testerEmail,
  app_metadata: { provider: "email" },
  user_metadata: { full_name: "Fixture Tester" },
  created_at: "2026-01-01T00:00:00.000Z",
};

const readJson = async (request) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
};

const sendJson = (response, status, body) => {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
};

const accessToken = ["eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9", Buffer.from(
  JSON.stringify({ sub: userId, role: "authenticated", exp: 4102444800 }),
).toString("base64url"), "local-fixture-not-a-signature"].join(".");

export function makeBetaBackend() {
  const state = {
    signIns: 0, saveWrites: 0, savedReads: 0, saved: false, shopClicks: 0,
    reportWrites: 0, reportEvents: 0,
  };
  async function handle(request, response, url) {
    const method = request.method;
    const key = `${method} ${url.pathname}`;
    switch (key) {
      case "POST /auth/v1/token": {
        assert.equal(url.searchParams.get("grant_type"), "password");
        const body = await readJson(request);
        assert.equal(body.email, testerEmail);
        assert.equal(body.password, testerPassword);
        state.signIns++;
        sendJson(response, 200, {
          access_token: accessToken,
          token_type: "bearer",
          refresh_token: "offline-fixture-refresh-token",
          expires_in: 3600,
          user,
        });
        return true;
      }
      case "POST /auth/v1/logout":
        assert.equal(request.headers.authorization, `Bearer ${accessToken}`);
        response.writeHead(204).end();
        return true;
      case "GET /rest/v1/products":
        sendJson(response, 200, [{
          id: productId,
          title: fixtureTitle,
          brand: "Fixture Outfitters",
          price: "29.00",
          url: new URL(storePath, url.origin).href,
          category: "Bags",
          image_url: null,
          user_id: sellerId,
          created_at: "2026-01-01T00:00:00.000Z",
          catalog_product_id: null,
          catalog_variant_id: null,
          product_moderation: null,
        }]);
        return true;
      case "GET /rest/v1/user_profiles": {
        const profile = {
          user_id: userId,
          display_name: "Fixture Tester",
          avatar_url: null,
          bio: null,
          taste_onboarding_version: null,
        };
        sendJson(response, 200,
          url.searchParams.has("user_id") && url.searchParams.get("user_id") === `eq.${userId}`
            ? [profile] : []);
        return true;
      }
      case "GET /rest/v1/product_saves":
        assert.equal(request.headers.authorization, `Bearer ${accessToken}`);
        assert.equal(url.searchParams.get("user_id"), `eq.${userId}`);
        state.savedReads++;
        sendJson(response, 200, state.saved ? [{ product_id: productId }] : []);
        return true;
      case "POST /rest/v1/product_saves": {
        assert.equal(request.headers.authorization, `Bearer ${accessToken}`);
        const body = await readJson(request);
        assert.deepEqual(body, { user_id: userId, product_id: productId });
        state.saveWrites++;
        state.saved = true;
        response.writeHead(201).end();
        return true;
      }
      case "POST /rest/v1/product_reports": {
        assert.equal(request.headers.authorization, `Bearer ${accessToken}`);
        const body = await readJson(request);
        assert.deepEqual(body, {
          product_id: productId,
          reporter_id: userId,
          reason: "spam",
          details: fixtureReportDetails,
        });
        state.reportWrites++;
        response.writeHead(201).end();
        return true;
      }
      case "POST /rest/v1/user_events": {
        assert.equal(request.headers.authorization, `Bearer ${accessToken}`);
        const event = await readJson(request);
        if (event.event_type === "shop_click") {
          assert.equal(event.product_id, productId);
          state.shopClicks++;
        } else if (event.event_type === "product_report") {
          assert.equal(event.product_id, productId);
          assert.deepEqual(event.metadata, { reason: "spam" });
          state.reportEvents++;
        }
        response.writeHead(201).end();
        return true;
      }
      case "POST /rest/v1/user_profiles":
        assert.equal(request.headers.authorization, `Bearer ${accessToken}`);
        response.writeHead(201).end();
        return true;
      case "GET /rest/v1/user_taste_onboarding":
      case "GET /rest/v1/product_likes":
      case "GET /rest/v1/user_follows":
      case "GET /rest/v1/user_taste_affinities":
        assert.equal(request.headers.authorization, `Bearer ${accessToken}`);
        sendJson(response, 200, []);
        return true;
      case "GET /fixture-store/item":
        assert.equal(url.pathname + url.search, storePath);
        response.writeHead(200, { "Content-Type": "text/html" });
        response.end("<!doctype html><title>Fixture Store</title><h1>Fixture Store</h1>");
        return true;
      default:
        return false;
    }
  }
  return { state, handle };
}
