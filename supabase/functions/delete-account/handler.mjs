const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const headers = {
  "Content-Type": "application/json", "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status, error) => new Response(JSON.stringify({ error }), { status, headers });

export function accountDeletionHandler({ verifyUser, now = () => Math.floor(Date.now() / 1000) }) {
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
      if (!body || Object.keys(body).length !== 1 || body.confirmation !== "DELETE") {
        return reply(400, "confirmation_required");
      }
    } catch {
      return reply(400, "confirmation_required");
    }
    // Deliberate hard stop. No mutation path, enabling flag, or admin credential.
    return reply(503, "account_deletion_not_available");
  };
}
