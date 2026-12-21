import { getListingPhotoFormat } from "./listingDraft";
import { isBoundedImageSize, MAX_SDK_HEIC_INPUT_BYTES } from "./stagingHeicUpload";
import type { PickedListingPhoto } from "./storeListingPhoto";

const maxSide = 1600;
const maxCopyBytes = 4 * 1024 * 1024;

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
  if (input.size < 6 || input.size > MAX_SDK_HEIC_INPUT_BYTES) throw new Error("JPEG size outside local limits");
  const marker = new Uint8Array(await input.slice(0, 3).arrayBuffer());
  if (marker[0] !== 255 || marker[1] !== 216 || marker[2] !== 255) throw new Error("Expected JPEG bytes");
  assertActive(signal);
  const bitmap = await createImageBitmap(input);
  try {
    assertActive(signal);
    if (!isBoundedImageSize(bitmap.width, bitmap.height)) throw new Error("Photo dimensions outside local limits");
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("A JPEG copy isn’t available in this browser");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const output = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("JPEG copy unavailable")), "image/jpeg", 0.78));
    assertActive(signal);
    if (output.type !== "image/jpeg" || output.size < 6 || output.size > maxCopyBytes) throw new Error("JPEG copy too large");
    return {
      uri: await localDataUrl(output, signal), fileName: "smaller-copy.jpg", mimeType: "image/jpeg",
      width: canvas.width, height: canvas.height, fileSize: output.size,
    };
  } finally {
    bitmap.close();
  }
}
