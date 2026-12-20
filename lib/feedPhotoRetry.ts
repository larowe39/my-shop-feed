import { isPrivateStagingListingPhoto } from "./stagingListingPhotos.ts";

export type FeedPhotoVisibility = "visible" | "covered" | "hidden";
export type FeedPhotoRetry = { scope: string; attempt: number };

export function feedPhotoScope(listingId: string, uri: string | null, visibility: FeedPhotoVisibility) {
  return JSON.stringify([listingId, uri, visibility]);
}

export function feedPhotoAttempt(scope: string, retry: FeedPhotoRetry | null) {
  return retry?.scope === scope ? retry.attempt : 0;
}

export function feedPhotoCachePolicy(uri: string | null, visibility: FeedPhotoVisibility, attempt: number) {
  // Private and covered media keep their own access/disclosure path.
  return uri && visibility === "visible" && attempt > 0 && !isPrivateStagingListingPhoto(uri)
    ? "reload" : undefined;
}
