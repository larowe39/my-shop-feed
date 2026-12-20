import { STAGING_LISTING_PHOTO_ORIGIN } from "./stagingListingPhotos.ts";

export function isStagingEnvironment(endpoint = process.env.EXPO_PUBLIC_SUPABASE_URL): boolean {
  return endpoint === STAGING_LISTING_PHOTO_ORIGIN || endpoint === STAGING_LISTING_PHOTO_ORIGIN + "/";
}

// The launcher captured this checkout at startup. It is not proof that fast
// refresh did not subsequently see local edits.
export function stagingLaunchLabel(
  marker = process.env.EXPO_PUBLIC_PENCHANT_PILOT_LAUNCH_SOURCE,
  endpoint = process.env.EXPO_PUBLIC_SUPABASE_URL,
): string | null {
  if (!isStagingEnvironment(endpoint)) return null;
  const match = /^(clean|edited):([0-9a-f]{12})$/.exec(marker ?? "");
  if (!match || match[0] !== marker) return null;
  return match[1] === "edited" ? `Started from ${match[2]} with local edits` : `Started from ${match[2]}`;
}

export function stagingCatalogRequiresSignIn(
  viewerId: string | null | undefined,
  errorCode: string | null | undefined,
  endpoint = process.env.EXPO_PUBLIC_SUPABASE_URL,
): boolean {
  return !viewerId && errorCode === "42501" && isStagingEnvironment(endpoint);
}

/** Never log raw API messages, identifiers, parameters, or session data. */
export function describeSetupRead(error?: { code?: string } | null): string {
  if (!error) return "OK";
  switch (error.code) {
    case "42P01":
    case "42703":
    case "PGRST204":
    case "PGRST205":
      return "schema mismatch";
    case "42501":
      return "permission denied";
    default:
      return "unavailable";
  }
}
