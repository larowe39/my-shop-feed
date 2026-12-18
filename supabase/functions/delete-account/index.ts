import { accountDeletionHandler } from "./handler.mjs";

import { stagingPreviewConfig } from "./staging-preview.mjs";

const projectUrl = Deno.env.get("SUPABASE_URL");
const anonKey = Deno.env.get("SUPABASE_ANON_KEY");

Deno.serve(accountDeletionHandler({
  stagingPreview: stagingPreviewConfig({
    projectUrl, anonKey, enabled: Deno.env.get("PENCHANT_STAGING_DELETION_PREVIEW"),
    expectedUserId: Deno.env.get("PENCHANT_STAGING_DELETION_PREVIEW_USER_ID"),
  }),
  verifyUser: async (token: string) => {
    if (!projectUrl || !anonKey) throw new Error("auth_unavailable");
    const res = await fetch(new URL("/auth/v1/user", projectUrl), {
      headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (res.status === 401 || res.status === 403) return null;
    if (!res.ok) throw new Error("auth_unavailable");
    return await res.json();
  },
}));
