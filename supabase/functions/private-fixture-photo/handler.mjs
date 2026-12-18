export const STAGE = "https://vmyxehlsuxkgfebbbzmv.supabase.co";
export const BUCKET = "penchant-private-photo-gateway-fixtures";
const EMAIL = "penchant-staging-delete@example.com";
const PHOTOS = new Set(["fixture-listed.png", "fixture-orphan.png"]);
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const fail = (status) => new Response(null, { status, headers });
const SIGNATURE = [137,80,78,71,13,10,26,10];
const MAX_BYTES = 4096;

function validClaims(token, id, now) {
  try {
    // The caller has already been verified online with this exact token.
    const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return claims.sub === id && claims.role === "authenticated" && UUID.test(claims.session_id ?? "") &&
      Number.isSafeInteger(claims.exp) && claims.exp > now;
  } catch {
    return false;
  }
}

async function boundedPng(response) {
  if (response.headers.get("content-type")?.split(";")[0].trim() !== "image/png") return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(MAX_BYTES);
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.byteLength > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, size);
    size += value.byteLength;
  }
  return size > 24 && SIGNATURE.every((byte, i) => bytes[i] === byte) ? bytes.slice(0, size) : null;
}

export function privateFixturePhotoHandler({
  projectUrl, enabled, fixtureUserId, anonKey, serviceRoleKey,
  fetchImpl = fetch, now = () => Math.floor(Date.now() / 1000),
}) {
  return async (request) => {
    if (projectUrl !== STAGE || enabled !== "1" || !UUID.test(fixtureUserId ?? "") ||
        !anonKey || !serviceRoleKey || serviceRoleKey === anonKey) return fail(503);
    if (request.method !== "GET") return fail(405);
    const url = new URL(request.url);
    const photo = url.searchParams.get("photo");
    if (url.searchParams.size !== 1 || !PHOTOS.has(photo)) return fail(400);
    const token = request.headers.get("authorization")?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
    if (!token || token.length > 8192) return fail(401);

    async function activeFixture() {
      const response = await fetchImpl(new URL("/auth/v1/user", STAGE), {
        method: "GET",
        headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
        redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
      });
      if (response.status === 401 || response.status === 403) return 401;
      if (!response.ok) return 503;
      const user = await response.json();
      if (user?.id !== fixtureUserId || user.email !== EMAIL || !user.email_confirmed_at) return 403;
      return validClaims(token, user.id, now()) ? 200 : 401;
    }

    try {
      const active = await activeFixture();
      if (active !== 200) return fail(active);
      // Only this method/path/identity uses the server-side role. No urls, identities,
      // or other header values in this request are chosen by the caller.
      const object = new URL(`/storage/v1/object/authenticated/${BUCKET}/${fixtureUserId}/${photo}`, STAGE);
      const response = await fetchImpl(object, {
        method: "GET",
        headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
        redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
      });
      if (response.status === 404) return fail(404);
      if (response.status !== 200) return fail(503);
      const bytes = await boundedPng(response);
      if (!bytes) return fail(503);
      // Recheck after the privileged read; no bytes leave if the session was
      // revoked during the fetch. This isn't atomic with revocation after this check.
      const stillActive = await activeFixture();
      if (stillActive !== 200) return fail(stillActive);
      return new Response(bytes, { status: 200, headers: { ...headers, "Content-Type": "image/png" } });
    } catch {
      return fail(503);
    }
  };
}
