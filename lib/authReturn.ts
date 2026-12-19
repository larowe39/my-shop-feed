import { listingSignInReturnId } from "./listingSignInReturn.ts";

type ReturnTarget = { kind: "listing" | "seller"; id: string } | { kind: "upload" | "history" | "following" | "profile" | "search"; id?: never };
type RouteParams = { listing?: unknown; seller?: unknown; upload?: unknown; history?: unknown; following?: unknown; profile?: unknown; search?: unknown; id?: unknown; userId?: unknown };

export const uploadSignInHref = { pathname: "/sign-in", params: { upload: "1" } } as const;
export const followingSignInHref = { pathname: "/sign-in", params: { following: "1" } } as const;
export const profileSignInHref = { pathname: "/sign-in", params: { profile: "1" } } as const;
export const searchSignInHref = { pathname: "/sign-in", params: { search: "1" } } as const;
export const historySignInHref = { pathname: "/sign-in", params: { history: "1" } } as const;

export function authReturnTarget(params: RouteParams): ReturnTarget | null {
  if ([params.listing, params.seller, params.upload, params.history, params.following, params.profile, params.search].filter((value) => value != null).length > 1) return null;
  if (params.search === "1") return { kind: "search" };
  if (params.upload === "1") return { kind: "upload" };
  if (params.history === "1") return { kind: "history" };
  if (params.profile === "1") return { kind: "profile" };
  if (params.following === "1") return { kind: "following" };
  const listing = listingSignInReturnId(params.listing);
  const seller = listingSignInReturnId(params.seller);
  return listing ? { kind: "listing", id: listing } : seller ? { kind: "seller", id: seller } : null;
}

export function authReturnTargetForRoute(segments: readonly string[], params: RouteParams): ReturnTarget | null {
  const [first, second] = segments;
  if (first === "sign-in" || first === "onboarding") return authReturnTarget(params);
  if (first === "[id]") return authReturnTarget({ listing: params.id });
  if (first === "seller" && second === "[userId]") return authReturnTarget({ seller: params.userId });
  if (first === "upload" || (first === "(tabs)" && second === "upload")) return { kind: "upload" };
  if (first === "profile" || (first === "(tabs)" && second === "profile")) return { kind: "profile" };
  if (first === "search" || (first === "(tabs)" && second === "search")) return { kind: "search" };
  if (first === "recently-viewed") return { kind: "history" };
  if (!first || first === "index" || (first === "(tabs)" && (!second || second === "index"))) {
    return authReturnTarget({ following: params.following });
  }
  return null;
}

export function sellerSignInHref(value: unknown) {
  const seller = listingSignInReturnId(value);
  return seller ? { pathname: "/sign-in" as const, params: { seller } } : "/sign-in" as const;
}

export function authOnboardingHref(target: ReturnTarget | null) {
  if (target?.kind === "search") return { pathname: "/onboarding" as const, params: { search: "1" } };
  if (target?.kind === "upload") return { pathname: "/onboarding" as const, params: { upload: "1" } };
  if (target?.kind === "history") return { pathname: "/onboarding" as const, params: { history: "1" } };
  if (target?.kind === "profile") return { pathname: "/onboarding" as const, params: { profile: "1" } };
  if (target?.kind === "following") return { pathname: "/onboarding" as const, params: { following: "1" } };
  const id = listingSignInReturnId(target?.id);
  if (id && target?.kind === "listing") return { pathname: "/onboarding" as const, params: { listing: id } };
  if (id && target?.kind === "seller") return { pathname: "/onboarding" as const, params: { seller: id } };
  return "/onboarding" as const;
}

export function afterAuthReturnHref(target: ReturnTarget | null) {
  if (target?.kind === "search") return "/search" as const;
  if (target?.kind === "upload") return "/upload" as const;
  if (target?.kind === "history") return "/recently-viewed" as const;
  if (target?.kind === "profile") return "/profile" as const;
  if (target?.kind === "following") return { pathname: "/" as const, params: { following: "1" } };
  const id = listingSignInReturnId(target?.id);
  if (id && target?.kind === "listing") return { pathname: "/[id]" as const, params: { id } };
  if (id && target?.kind === "seller") return { pathname: "/seller/[userId]" as const, params: { userId: id } };
  return "/" as const;
}
