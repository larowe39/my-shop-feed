import { privateFixturePhotoHandler } from "./handler.mjs";

Deno.serve(privateFixturePhotoHandler({
  projectUrl: Deno.env.get("SUPABASE_URL"),
  enabled: Deno.env.get("PENCHANT_STAGING_PRIVATE_PHOTO_GATEWAY"),
  fixtureUserId: Deno.env.get("PENCHANT_STAGING_PRIVATE_PHOTO_USER_ID"),
  anonKey: Deno.env.get("SUPABASE_ANON_KEY"),
  serviceRoleKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
}));
