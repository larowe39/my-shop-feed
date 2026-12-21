import { CATEGORIES } from "../constants/categories.ts";
import { listingSignInReturnId, listingGalleryReturn, listingGalleryRouteParams, type ListingGalleryReturn } from "./listingSignInReturn.ts";

type ReturnTarget = { kind: "listing"; id: string; gallery?: ListingGalleryReturn; fromDiscover?: true } | { kind: "seller" | "brand" | "category"; id: string } | { kind: "upload" | "history" | "following" | "profile" | "search"; id?: never };
type RouteParams = { listing?: unknown; seller?: unknown; upload?: unknown; history?: unknown; following?: unknown; profile?: unknown; search?: unknown; id?: unknown; userId?: unknown;
  returnBrand?: unknown; returnCategory?: unknown; brand?: unknown; category?: unknown; galleryTag?: unknown; galleryOrigin?: unknown; fromDiscover?: unknown };

export const uploadSignInHref = { pathname: "/sign-in", params: { upload: "1" } } as const;
export const followingSignInHref = { pathname: "/sign-in", params: { following: "1" } } as const;
export const profileSignInHref = { pathname: "/sign-in", params: { profile: "1" } } as const;
export const searchSignInHref = { pathname: "/sign-in", params: { search: "1" } } as const;
export const historySignInHref = { pathname: "/sign-in", params: { history: "1" } } as const;

function collectionId(kind: "brand" | "category", value: unknown): string | null {
  if (typeof value !== "string") return null;
  const label = value.trim();
  if (kind === "category") return label === "all" || CATEGORIES.some(({ id }) => id === label) ? label : null;
  // Pass one label as a route parameter, never a URL or another route.
  if (!label || label.length > 100 || label === "." || label === ".." ||
      [...label].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127) ||
      label.includes("/") || label.includes("\\")) return null;
  return label;
}

export function collectionSignInHref(kind: "brand" | "category", value: unknown) {
  const id = collectionId(kind, value);
  if (!id) return searchSignInHref;
  return kind === "brand" ? { pathname: "/sign-in" as const, params: { returnBrand: id } }
    : { pathname: "/sign-in" as const, params: { returnCategory: id } };
}

export function authReturnTarget(params: RouteParams): ReturnTarget | null {
  if ([params.listing, params.seller, params.upload, params.history, params.following, params.profile, params.search, params.returnBrand, params.returnCategory].filter((value) => value != null).length > 1) return null;
  if (params.search === "1") return { kind: "search" };
  if (params.upload === "1") return { kind: "upload" };
  if (params.history === "1") return { kind: "history" };
  if (params.profile === "1") return { kind: "profile" };
  if (params.following === "1") return { kind: "following" };
  const brand = collectionId("brand", params.returnBrand);
  const category = collectionId("category", params.returnCategory);
  if (brand) return { kind: "brand", id: brand };
  if (category) return { kind: "category", id: category };
  const listing = listingSignInReturnId(params.listing);
  const seller = listingSignInReturnId(params.seller);
  const gallery = listing ? listingGalleryReturn(params.galleryTag, params.galleryOrigin) : undefined;
  return listing ? { kind: "listing", id: listing,
    ...(gallery ? { gallery } : params.fromDiscover === "1" ? { fromDiscover: true } : {}) }
    : seller ? { kind: "seller", id: seller } : null;
}

export function authReturnTargetForRoute(segments: readonly string[], params: RouteParams): ReturnTarget | null {
  const [first, second] = segments;
  if (first === "sign-in" || first === "onboarding") return authReturnTarget(params);
  if (first === "[id]") return authReturnTarget({
    listing: params.id, galleryTag: params.galleryTag, galleryOrigin: params.galleryOrigin, fromDiscover: params.fromDiscover,
  });
  if (first === "seller" && second === "[userId]") return authReturnTarget({ seller: params.userId });
  if (first === "brand" && second === "[brand]") return authReturnTarget({ returnBrand: params.brand });
  if (first === "category" && second === "[category]") return authReturnTarget({ returnCategory: params.category });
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

function listingContinuationParams(target: Extract<ReturnTarget, { kind: "listing" }>) {
  if (target.gallery) return listingGalleryRouteParams(target.gallery);
  // A fixed internal hint preserves the signed-in detail reader. It does
  // not authorize requests, pass a URL, or carry a mutation across sign-in.
  return target.fromDiscover === true ? { fromDiscover: "1" as const } : {};
}

export function authOnboardingHref(target: ReturnTarget | null) {
  if (target?.kind === "search") return { pathname: "/onboarding" as const, params: { search: "1" } };
  if (target?.kind === "upload") return { pathname: "/onboarding" as const, params: { upload: "1" } };
  if (target?.kind === "history") return { pathname: "/onboarding" as const, params: { history: "1" } };
  if (target?.kind === "profile") return { pathname: "/onboarding" as const, params: { profile: "1" } };
  if (target?.kind === "following") return { pathname: "/onboarding" as const, params: { following: "1" } };
  if (target?.kind === "brand" || target?.kind === "category") {
    const collection = collectionId(target.kind, target.id);
    if (collection) return target.kind === "brand" ? { pathname: "/onboarding" as const, params: { returnBrand: collection } }
      : { pathname: "/onboarding" as const, params: { returnCategory: collection } };
  }
  const id = listingSignInReturnId(target?.id);
  if (id && target?.kind === "listing") return { pathname: "/onboarding" as const, params: { listing: id, ...listingContinuationParams(target) } };
  if (id && target?.kind === "seller") return { pathname: "/onboarding" as const, params: { seller: id } };
  return "/onboarding" as const;
}

export function afterAuthReturnHref(target: ReturnTarget | null) {
  if (target?.kind === "search") return "/search" as const;
  if (target?.kind === "upload") return "/upload" as const;
  if (target?.kind === "history") return "/recently-viewed" as const;
  if (target?.kind === "profile") return "/profile" as const;
  if (target?.kind === "following") return { pathname: "/" as const, params: { following: "1" } };
  if (target?.kind === "brand" || target?.kind === "category") {
    const collection = collectionId(target.kind, target.id);
    if (collection) return target.kind === "brand" ? { pathname: "/brand/[brand]" as const, params: { brand: collection } }
      : { pathname: "/category/[category]" as const, params: { category: collection } };
  }
  const id = listingSignInReturnId(target?.id);
  if (id && target?.kind === "listing") return { pathname: "/[id]" as const, params: { id, ...listingContinuationParams(target) } };
  if (id && target?.kind === "seller") return { pathname: "/seller/[userId]" as const, params: { userId: id } };
  return "/" as const;
}
