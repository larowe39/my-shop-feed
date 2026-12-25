// Limits for private local recognition, not the limits for publishing a photo.
export const MAX_BARCODE_SOURCE_BYTES = 12 * 1024 * 1024;
export const MAX_BARCODE_SOURCE_PIXELS = 24_000_000;

export type BarcodeSourceSize = { width?: number; height?: number; fileSize?: number | null };
export type LocalRetailBarcodeRead = { printedCodes: string[]; sourceTooLarge?: true; failure?: "unsupported" | "unavailable" };

export function isBarcodeSourceTooLarge({ width, height, fileSize }: BarcodeSourceSize) {
  if (typeof fileSize === "number" && Number.isSafeInteger(fileSize) && fileSize > MAX_BARCODE_SOURCE_BYTES) return true;
  return typeof width === "number" && typeof height === "number" &&
    Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0 &&
    width * height > MAX_BARCODE_SOURCE_PIXELS;
}
