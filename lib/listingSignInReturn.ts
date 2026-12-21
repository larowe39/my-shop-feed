// Accept a listing ID, not a caller-supplied redirect URL. Both paths below
// are app routes, and a listing remains subject to normal visibility checks.
const listingUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function listingSignInReturnId(value: unknown): string | null {
  return typeof value === "string" && value.length === 36 && listingUuid.test(value)
    ? value.toLowerCase()
    : null;
}

export type ListingGalleryReturn = { tag: string; origin?: string };

export function listingGalleryReturn(tag: unknown, origin?: unknown): ListingGalleryReturn | undefined {
  const validTag = listingSignInReturnId(tag);
  const validOrigin = listingSignInReturnId(origin);
  if (!validTag || (origin != null && !validOrigin)) return undefined;
  return { tag: validTag, ...(validOrigin ? { origin: validOrigin } : {}) };
}

export function listingGalleryRouteParams(gallery?: ListingGalleryReturn) {
  const safe = listingGalleryReturn(gallery?.tag, gallery?.origin);
  return safe ? { galleryTag: safe.tag, ...(safe.origin ? { galleryOrigin: safe.origin } : {}) } : {};
}

export function listingSignInHref(value: unknown, gallery?: ListingGalleryReturn) {
  const listing = listingSignInReturnId(value);
  return listing
    ? { pathname: "/sign-in" as const, params: { listing, ...listingGalleryRouteParams(gallery) } }
    : "/sign-in" as const;
}

export function afterListingSignInHref(value: unknown) {
  const id = listingSignInReturnId(value);
  return id ? { pathname: "/[id]" as const, params: { id } } : "/" as const;
}

// Preserve only a public listing ID while a required onboarding screen
// interrupts sign-in. Other routes cannot supply a continuation.
export function listingIdForOnboardingRoute(
  segment: string | undefined,
  params: { id?: unknown; listing?: unknown },
): string | null {
  if (segment === "[id]") return listingSignInReturnId(params.id);
  if (segment === "sign-in" || segment === "onboarding") return listingSignInReturnId(params.listing);
  return null;
}

export function listingAwareOnboardingHref(value: unknown) {
  const listing = listingSignInReturnId(value);
  return listing ? { pathname: "/onboarding" as const, params: { listing } } : "/onboarding" as const;
}
