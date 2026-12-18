// Accept a listing ID, not a caller-supplied redirect URL. Both paths below
// are app routes, and a listing remains subject to normal visibility checks.
const listingUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function listingSignInReturnId(value: unknown): string | null {
  return typeof value === "string" && value.length === 36 && listingUuid.test(value)
    ? value.toLowerCase()
    : null;
}

export function listingSignInHref(value: unknown) {
  const listing = listingSignInReturnId(value);
  return listing
    ? { pathname: "/sign-in" as const, params: { listing } }
    : "/sign-in" as const;
}

export function afterListingSignInHref(value: unknown) {
  const id = listingSignInReturnId(value);
  return id ? { pathname: "/[id]" as const, params: { id } } : "/" as const;
}
