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

export type StagingPhotoBytes = { bytes: Uint8Array<ArrayBuffer>; mime: string };
export type StagingPhotoAttempt = { photo: StagingPhotoBytes | null; retryable: boolean };
export const STAGING_LISTING_PHOTO_DEADLINE_MS = 12_000;

// Resolve on the deadline even if a transport ignores its abort signal.
// A retired result is never returned to the image surface.
export async function boundedStagingPhotoAttempt(
  owner: AbortSignal, run: (signal: AbortSignal) => Promise<StagingPhotoAttempt>,
  timeoutMs = STAGING_LISTING_PHOTO_DEADLINE_MS,
): Promise<StagingPhotoAttempt | null> {
  if (owner.aborted) return null;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let canceled: (() => void) | undefined;
  try {
    const stop = new Promise<StagingPhotoAttempt | null>((resolve) => {
      canceled = () => { resolve(null); controller.abort(); };
      owner.addEventListener("abort", canceled, { once: true });
      timer = setTimeout(() => { resolve({ photo: null, retryable: true }); controller.abort(); }, timeoutMs);
    });
    const result = await Promise.race([
      stop, Promise.resolve().then(() => controller.signal.aborted ? null : run(controller.signal))
        .catch(() => ({ photo: null, retryable: true })),
    ]);
    return owner.aborted ? null : result;
  } finally {
    clearTimeout(timer);
    if (canceled) owner.removeEventListener("abort", canceled);
  }
}

export async function readStagingListingPhoto(response: Response, signal?: AbortSignal): Promise<StagingPhotoBytes | null> {
  const mime = response.headers.get("content-type")?.split(";")[0];
  if (response.status !== 200 || !mime || !types.has(mime) ||
      !response.headers.get("cache-control")?.split(",").some((part) => part.trim().toLowerCase() === "no-store")) {
    void response.body?.cancel().catch(() => {});
    return null;
  }
  const reader = response.body?.getReader();
  if (!reader) return null;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  if (signal?.aborted) { cancel(); reader.releaseLock(); return null; }
  signal?.addEventListener("abort", cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (signal?.aborted) return null;
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_STAGING_LISTING_PHOTO_BYTES) {
        cancel();
        return null;
      }
      chunks.push(part.value);
    }
  } finally {
    signal?.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
  if (signal?.aborted || size === 0) return null;
  const bytes = new Uint8Array(size);
  let position = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, position);
    position += chunk.byteLength;
  }
  return { bytes, mime };
}
