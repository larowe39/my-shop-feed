export const STAGING_LISTING_PHOTO_ORIGIN = "https://vmyxehlsuxkgfebbbzmv.supabase.co";
const productPhotoPrefix = "/storage/v1/object/public/product-images/";
const allowedOwnerIds = new Set([
  "d7915650-ffbf-4c8c-a7a7-1585f0f5f364",
  "dce1f651-5498-47e9-8fae-f6c342ba3ec2",
]);
const photoFile = /^\d{13}-[a-f0-9]{1,32}\.(jpg|png|webp)$/;
const types = new Set(["image/jpeg", "image/png", "image/webp"]);
export const MAX_STAGING_LISTING_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_STAGING_LISTING_PHOTO_RETRIES = 2;

export function canRetryStagingListingPhotoStatus(status: number): boolean {
  // Keep auth denials, missing files, and rate limits fail-closed.
  return [408, 500, 502, 503, 504].includes(status);
}

export function isPrivateStagingListingPhoto(uri?: string | null): boolean {
  try {
    const url = new URL(uri ?? "");
    return url.origin === STAGING_LISTING_PHOTO_ORIGIN && url.pathname.startsWith(productPhotoPrefix);
  } catch {
    return false;
  }
}

export function stagingListingPhotoRequest(
  uri: string, ownerId: string | null | undefined, viewerId: string | undefined,
  projectUrl: string | undefined, enabled: string | undefined,
): URL | null {
  if (enabled !== "1" || ![STAGING_LISTING_PHOTO_ORIGIN, STAGING_LISTING_PHOTO_ORIGIN + "/"].includes(projectUrl ?? "") ||
      !ownerId || viewerId !== ownerId || !allowedOwnerIds.has(ownerId) || !isPrivateStagingListingPhoto(uri)) return null;

  const url = new URL(uri);
  if (url.username || url.password || url.search || url.hash) return null;
  const path = url.pathname.slice(productPhotoPrefix.length);
  const [owner, filename, extra] = path.split("/");
  if (owner !== ownerId || !photoFile.test(filename ?? "") || extra !== undefined) return null;

  const gateway = new URL("/functions/v1/private-listing-photo", STAGING_LISTING_PHOTO_ORIGIN);
  gateway.searchParams.set("path", path);
  return gateway;
}

// Explain a known viewer limitation, never a possible network outage.
export function stagingPreviewUnavailableAfterPublish(
  locator: string | null | undefined, ownerId: string, projectUrl: string | undefined, enabled: string | undefined,
): boolean {
  if (!locator || !ownerId || ![STAGING_LISTING_PHOTO_ORIGIN, STAGING_LISTING_PHOTO_ORIGIN + "/"].includes(projectUrl ?? "") ||
      !isPrivateStagingListingPhoto(locator)) return false;
  return stagingListingPhotoRequest(locator, ownerId, ownerId, projectUrl, enabled) === null;
}

export async function readStagingListingPhoto(response: Response) {
  const mime = response.headers.get("content-type")?.split(";")[0];
  if (response.status !== 200 || !mime || !types.has(mime) ||
      !response.headers.get("cache-control")?.split(",").some((part) => part.trim().toLowerCase() === "no-store")) return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_STAGING_LISTING_PHOTO_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  if (size === 0) return null;
  const bytes = new Uint8Array(size);
  let position = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, position);
    position += chunk.byteLength;
  }
  return { bytes, mime };
}
