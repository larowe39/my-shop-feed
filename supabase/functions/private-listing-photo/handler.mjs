export const STAGE = "https://vmyxehlsuxkgfebbbzmv.supabase.co";
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const ACCOUNTS = new Map([
  ["d7915650-ffbf-4c8c-a7a7-1585f0f5f364", "penchant-staging-delete@example.com"],
  ["dce1f651-5498-47e9-8fae-f6c342ba3ec2", "penchant-staging-photo-control@example.com"],
]);
const PHOTO = /^([0-9a-f-]{36})\/([0-9]{13}-[0-9a-f]{1,32}\.(jpg|png|webp))$/;
const MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const MAX_BYTES = 5 * 1024 * 1024;
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  // The bearer is supplied explicitly; no cookies/credentialed CORS support.
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info",
};
const empty = (status) => new Response(null, { status, headers });
const bytesEqual = (data, offset, signature) => signature.every((byte, i) => data[offset + i] === byte);

function validRaster(data, ext) {
  if (ext === "jpg") return data.length > 4 && bytesEqual(data, 0, [255, 216, 255]);
  if (ext === "png") return data.length > 24 && bytesEqual(data, 0, [137, 80, 78, 71, 13, 10, 26, 10]);
  return data.length > 16 && bytesEqual(data, 0, [82, 73, 70, 70]) && bytesEqual(data, 8, [87, 69, 66, 80]);
}

async function readRaster(response, ext) {
  if (response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== MIME[ext]) return null;
  const length = response.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || +length > MAX_BYTES)) return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return validRaster(bytes, ext) ? bytes : null;
}

function validClaims(token, userId, now) {
  try {
    const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return claims.sub === userId && claims.role === "authenticated" &&
      UUID.test(claims.session_id ?? "") && Number.isSafeInteger(claims.exp) && claims.exp > now;
  } catch {
    return false;
  }
}

export function privateListingPhotoHandler({ projectUrl, enabled, anonKey,
  fetchImpl = fetch, now = () => Math.floor(Date.now() / 1000) }) {
  return async (request) => {
    if (projectUrl !== STAGE || enabled !== "1" || !anonKey) return empty(503);
    if (request.method === "OPTIONS") return empty(204);
    if (request.method !== "GET") return empty(405);
    const params = new URL(request.url).searchParams;
    const match = params.size === 1 && PHOTO.exec(params.get("path") ?? "");
    if (!match || !ACCOUNTS.has(match[1])) return empty(400);
    const [, userId, fileName, extension] = match;
    const token = request.headers.get("authorization")?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
    if (!token || token.length > 8192) return empty(401);

    function get(path) {
      return fetchImpl(new URL(path, STAGE), {
        method: "GET",
        headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
        redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
      });
    }

    async function activeOwner() {
      const response = await get("/auth/v1/user");
      if (response.status === 401 || response.status === 403) return 401;
      if (!response.ok) return 503;
      const account = await response.json();
      if (account?.id !== userId || account.email !== ACCOUNTS.get(userId) || !account.email_confirmed_at) return 403;
      // Only parse claims of the exact token the online Auth service accepted.
      return validClaims(token, userId, now()) ? 200 : 401;
    }

    try {
      const pre = await activeOwner();
      if (pre !== 200) return empty(pre);
      const response = await get(`/storage/v1/object/authenticated/product-images/${userId}/${fileName}`);
      if (response.status === 404) return empty(404);
      if (response.status === 401 || response.status === 403) return empty(403);
      if (response.status !== 200) return empty(503);
      const bytes = await readRaster(response, extension);
      if (!bytes) return empty(503);
      const post = await activeOwner();
      if (post !== 200) return empty(post);
      // Revocation after this final check is not atomic with delivery.
      return new Response(bytes, { status: 200, headers: { ...headers, "Content-Type": MIME[extension] } });
    } catch {
      return empty(503);
    }
  };
}
