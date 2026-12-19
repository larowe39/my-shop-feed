import { STAGING_LISTING_PHOTO_ORIGIN } from "./stagingListingPhotos.ts";

export function isStagingEnvironment(endpoint = process.env.EXPO_PUBLIC_SUPABASE_URL): boolean {
  return endpoint === STAGING_LISTING_PHOTO_ORIGIN || endpoint === STAGING_LISTING_PHOTO_ORIGIN + "/";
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
