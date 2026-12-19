import { listingSignInReturnId } from "./listingSignInReturn.ts";

type ReturnTarget = { kind: "listing" | "seller"; id: string };
type RouteParams = { listing?: unknown; seller?: unknown; id?: unknown; userId?: unknown };

export function authReturnTarget(params: RouteParams): ReturnTarget | null {
  if (params.listing != null && params.seller != null) return null;
  const listing = listingSignInReturnId(params.listing);
  const seller = listingSignInReturnId(params.seller);
  return listing ? { kind: "listing", id: listing } : seller ? { kind: "seller", id: seller } : null;
}

export function authReturnTargetForRoute(segments: readonly string[], params: RouteParams): ReturnTarget | null {
  const [first, second] = segments;
  if (first === "sign-in" || first === "onboarding") return authReturnTarget(params);
  if (first === "[id]") return authReturnTarget({ listing: params.id });
  if (first === "seller" && second === "[userId]") return authReturnTarget({ seller: params.userId });
  return null;
}

export function sellerSignInHref(value: unknown) {
  const seller = listingSignInReturnId(value);
  return seller ? { pathname: "/sign-in" as const, params: { seller } } : "/sign-in" as const;
}

export function authOnboardingHref(target: ReturnTarget | null) {
  const id = listingSignInReturnId(target?.id);
  if (id && target?.kind === "listing") return { pathname: "/onboarding" as const, params: { listing: id } };
  if (id && target?.kind === "seller") return { pathname: "/onboarding" as const, params: { seller: id } };
  return "/onboarding" as const;
}

export function afterAuthReturnHref(target: ReturnTarget | null) {
  const id = listingSignInReturnId(target?.id);
  if (id && target?.kind === "listing") return { pathname: "/[id]" as const, params: { id } };
  if (id && target?.kind === "seller") return { pathname: "/seller/[userId]" as const, params: { userId: id } };
  return "/" as const;
}
