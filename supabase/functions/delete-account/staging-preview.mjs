export const STAGING_ORIGIN = "https://vmyxehlsuxkgfebbbzmv.supabase.co";
export const STAGING_CALLER = "penchant-staging-delete@example.com";
const queries = [
  ["listings", "products", "user_id"],
  ["likes", "product_likes", "user_id"],
  ["saves", "product_saves", "user_id"],
  ["profiles", "user_profiles", "user_id"],
  ["followsSent", "user_follows", "follower_id"],
  ["followsReceived", "user_follows", "following_id"],
  ["blocksCreated", "seller_blocks", "viewer_id"],
];

export function previewAllowed(config, user) {
  return config?.projectUrl === STAGING_ORIGIN && config.enabled === "1" &&
    config.expectedUserId === user.id && user.email === STAGING_CALLER && Boolean(user.email_confirmed_at);
}

export function stagingPreviewConfig({ projectUrl, enabled, expectedUserId, anonKey, fetchImpl = fetch }) {
  return {
    projectUrl,
    enabled,
    expectedUserId,
    async readInventory({ token, callerId }) {
      if (projectUrl !== STAGING_ORIGIN || enabled !== "1" || expectedUserId !== callerId || !anonKey ||
          !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(callerId)) {
        throw new Error("preview_not_available");
      }
      const results = await Promise.all(queries.map(async ([label, table, key]) => {
        const url = new URL(`/rest/v1/${table}`, STAGING_ORIGIN);
        url.search = new URLSearchParams({ select: key, [key]: `eq.${callerId}`, limit: "1" });
        try {
          const res = await fetchImpl(url, {
            method: "HEAD",
            headers: { apikey: anonKey, Authorization: `Bearer ${token}`, Prefer: "count=exact" },
            redirect: "error",
            signal: AbortSignal.timeout(5000),
          });
          const match = /^[^/]+\/(\d+)$/.exec(res.headers.get("content-range") ?? "");
          const count = match ? Number(match[1]) : NaN;
          return [label, res.ok && Number.isSafeInteger(count) ?
            { status: "visible_only", count } : { status: "unknown" }];
        } catch {
          return [label, { status: "unknown" }];
        }
      }));
      return Object.fromEntries(results);
    },
  };
}
