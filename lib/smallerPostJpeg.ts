import { getListingPhotoFormat } from "./listingDraft";
import { isBoundedImageSize, MAX_SDK_HEIC_INPUT_BYTES } from "./stagingHeicUpload";
import type { PickedListingPhoto } from "./storeListingPhoto";

import { webJpegDerivative } from "./webJpegDerivative";

export function canMakeSmallerPostJpeg(photo: PickedListingPhoto): boolean {
  const local = photo.uri.startsWith("blob:") ||
    (photo.uri.startsWith("data:image/jpeg;base64,") && photo.uri.length < MAX_SDK_HEIC_INPUT_BYTES * 1.38);
  return local && getListingPhotoFormat(photo)?.extension === "jpg" &&
    (photo.fileSize === undefined || (photo.fileSize > 0 && photo.fileSize <= MAX_SDK_HEIC_INPUT_BYTES)) &&
    isBoundedImageSize(photo.width, photo.height);
}

function assertActive(signal: AbortSignal) {
  if (signal.aborted) throw new Error("Photo copy cancelled");
}

function localDataUrl(blob: Blob, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const cancel = () => {
      reader.abort();
      reject(new Error("Photo copy cancelled"));
    };
    reader.onload = () => {
      if (typeof reader.result !== "string") reject(new Error("Photo copy not available"));
      else resolve(reader.result);
    };
    reader.onerror = () => reject(new Error("Photo copy not available"));
    reader.onloadend = () => signal.removeEventListener("abort", cancel);
    if (signal.aborted) { cancel(); return; }
    signal.addEventListener("abort", cancel, { once: true });
    reader.readAsDataURL(blob);
  });
}

/** Only a local JPEG is copied. Nothing is written, uploaded, or submitted here. */
export async function makeSmallerPostJpeg(photo: PickedListingPhoto, signal: AbortSignal): Promise<PickedListingPhoto> {
  assertActive(signal);
  if (!canMakeSmallerPostJpeg(photo) || !globalThis.createImageBitmap) throw new Error("Local JPEG copy unavailable");
  if (photo.uri.startsWith("blob:") && new URL(photo.uri).origin !== window.location.origin) {
    throw new Error("Expected a local photo");
  }
  const response = await fetch(photo.uri, { signal });
  if (!response.ok) throw new Error("Couldn’t read JPEG");
  const input = await response.blob();
  const copy = await webJpegDerivative(input, signal);
  return {
    uri: await localDataUrl(copy.blob, signal), fileName: "smaller-copy.jpg", mimeType: "image/jpeg",
    width: copy.width, height: copy.height, fileSize: copy.blob.size,
  };
}
