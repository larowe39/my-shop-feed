import { previewAllowed } from "./staging-preview.mjs";
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const headers = {
  "Content-Type": "application/json", "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status, error) => new Response(JSON.stringify({ error }), { status, headers });

export function accountDeletionHandler({ verifyUser, stagingPreview = null, now = () => Math.floor(Date.now() / 1000) }) {
  return async (request) => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return reply(405, "method_not_allowed");
    const token = request.headers.get("authorization")?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
    if (!token) return reply(401, "authentication_required");
    let user;
    try {
      // Verify this exact bearer token with Supabase Auth before decoding any claims.
      user = await verifyUser(token);
    } catch {
      return reply(503, "unavailable");
    }
    if (!user || !uuid.test(user.id ?? "")) return reply(401, "authentication_required");
    let claims;
    try {
      claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    } catch {
      return reply(401, "authentication_required");
    }
    const time = now();
    if (claims?.sub !== user.id || claims.role !== "authenticated" ||
        !uuid.test(claims.session_id ?? "") || !Number.isSafeInteger(claims.exp) ||
        claims.exp <= time) return reply(401, "authentication_required");
    if (!Array.isArray(claims.amr) || !claims.amr.some((entry) =>
      entry?.method === "password" && Number.isSafeInteger(entry.timestamp) &&
      entry.timestamp <= time && time - entry.timestamp <= 300)) {
      return reply(403, "recent_password_authentication_required");
    }
    let isPreview = false;
    try {
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
        return reply(400, "confirmation_required");
      }
      const reader = request.body.getReader();
      const decoder = new TextDecoder("utf-8", { fatal: true });
      let size = 0;
      let json = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 256) {
          await reader.cancel();
          return reply(400, "confirmation_required");
        }
        json += decoder.decode(value, { stream: true });
      }
      const body = JSON.parse(json + decoder.decode());
      const keys = body && Object.keys(body);
      isPreview = keys?.length === 2 && keys.includes("mode") && body.mode === "preview";
      if (!keys?.includes("confirmation") || (!isPreview && keys.length !== 1) || body.confirmation !== "DELETE") {
        return reply(400, "confirmation_required");
      }
    } catch {
      return reply(400, "confirmation_required");
    }
    if (isPreview) {
      if (!previewAllowed(stagingPreview, user)) return reply(503, "account_deletion_not_available");
      try {
        const inventory = await stagingPreview.readInventory({ token, callerId: user.id });
        return new Response(JSON.stringify({
          mode: "preview", deleted: false, ready: false, inventory,
          blockers: [
            "storage_ownership_not_verified",
            "database_dependency_coverage_not_verified",
            "session_and_write_fence_not_verified",
            "auth_deletion_not_enabled",
          ],
        }), { status: 200, headers });
      } catch {
        return reply(503, "inventory_unavailable");
      }
    }
    // Deliberate hard stop. No mutation path, enabling flag, or admin credential.
    return reply(503, "account_deletion_not_available");
  };
}
