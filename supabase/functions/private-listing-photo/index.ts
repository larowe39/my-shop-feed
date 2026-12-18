import { privateListingPhotoHandler } from "./handler.mjs";

Deno.serve(privateListingPhotoHandler({
  projectUrl: Deno.env.get("SUPABASE_URL"),
  enabled: Deno.env.get("PENCHANT_STAGING_LISTING_PHOTOS"),
  anonKey: Deno.env.get("SUPABASE_ANON_KEY"),
}));
