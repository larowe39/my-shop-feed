import { CatalogReadDeadlineError, catalogReadWithDeadline } from "./catalogReadDeadline.ts";

type PhotoAsset = {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  width?: number;
  height?: number;
  fileSize?: number;
};

export const MAX_SDK_HEIC_INPUT_BYTES = 20 * 1024 * 1024;
export const MAX_SDK_HEIC_PIXELS = 50_000_000;
export const STAGING_PHOTO_MAX_SIDE = 1920;
export const STAGING_PHOTO_BUCKET_BYTES = 5 * 1024 * 1024;
export const POST_PHOTO_CONVERSION_DEADLINE_MS = 15_000;
const stillHevcBrands = new Set(["heic", "heix"]);
const excludedBrands = new Set(["msf1", "hevc", "hevx", "avif", "avis"]);
const jpeg = { extension: "jpg", contentType: "image/jpeg" } as const;
const png = { extension: "png", contentType: "image/png" } as const;
const webp = { extension: "webp", contentType: "image/webp" } as const;
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

const preparationMessages = {
  "input-too-large": "This photo is too large. Choose a smaller copy.",
  "bucket-size-limit": "Choose a photo under 5 MB.",
  "unrecognized-format": "This photo couldn’t be opened. Choose a JPEG or PNG copy.",
  "heic-platform-unsupported": "To upload this HEIC photo, use the iPhone app or choose a JPEG or PNG copy.",
  "unsafe-input": "Choose a smaller copy of this photo, or export it as JPEG.",
  "conversion-timeout": "Preparing this photo took too long. Try again or choose a smaller JPEG.",
  "jpeg-resize-failed": "Couldn’t make a smaller copy of this iPhone photo. Choose a copy under 5 MB.",
  "heic-conversion-failed": "Couldn’t convert this iPhone photo. Choose a JPEG or PNG copy.",
  "web-jpeg-resize-failed": "Couldn’t make a smaller JPEG in this browser. Choose a copy under 5 MB.",
} as const;

export type StagingPhotoPreparationReason = keyof typeof preparationMessages;

export class StagingHeicUploadError extends Error {
  readonly reason: StagingPhotoPreparationReason;

  constructor(reason: StagingPhotoPreparationReason) {
    super(preparationMessages[reason]);
    this.reason = reason;
  }
}

export function isStagingPhotoUpload(url?: string) {
  return url === "https://vmyxehlsuxkgfebbbzmv.supabase.co" ||
    url === "https://vmyxehlsuxkgfebbbzmv.supabase.co/";
}

function codeAt(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

export function hasHeicFileType(bytes: Uint8Array): boolean {
  if (bytes.length < 16 || codeAt(bytes, 4) !== "ftyp") return false;
  const headLength = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
  if (headLength < 16 || headLength > Math.min(256, bytes.length) || headLength % 4 !== 0) return false;
  const major = codeAt(bytes, 8);
  if (!stillHevcBrands.has(major) && major !== "mif1") return false;
  const brands = [major];
  for (let i = 16; i < headLength; i += 4) brands.push(codeAt(bytes, i));
  return brands.some((brand) => stillHevcBrands.has(brand)) && !brands.some((brand) => excludedBrands.has(brand));
}

export function isBoundedImageSize(width?: number, height?: number) {
  return typeof width === "number" && typeof height === "number" &&
    Number.isSafeInteger(width) && Number.isSafeInteger(height) &&
    width > 0 && height > 0 && width * height <= MAX_SDK_HEIC_PIXELS;
}

function looksLikeJpeg(data: Uint8Array): boolean {
  return data.length >= 6 && data[0] === 255 && data[1] === 216 && data[2] === 255 &&
    data[data.length - 2] === 255 && data[data.length - 1] === 217;
}

// Use the picked bytes for the upload type. Native picker filenames and MIME
// can describe the original rather than the copied file. These are format
// signatures, not a substitute for platform decoding or server validation.
function portablePhotoFormat(bytes: Uint8Array) {
  if (bytes.length >= 6 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return jpeg;
  if (bytes.length >= 24 && pngSignature.every((byte, i) => bytes[i] === byte) && codeAt(bytes, 12) === "IHDR") return png;
  if (bytes.length >= 20 && codeAt(bytes, 0) === "RIFF" && codeAt(bytes, 8) === "WEBP" &&
    ["VP8 ", "VP8L", "VP8X"].includes(codeAt(bytes, 12))) return webp;
  return null;
}

export async function prepareStagingListingPhoto(
  asset: PhotoAsset, bytes: Uint8Array, platform: string,
  convertOnIphone: (uri: string) => Promise<Uint8Array>,
  conversionDeadlineMs?: number,
  convertWebJpeg?: (bytes: Uint8Array, signal: AbortSignal) => Promise<Uint8Array>,
) {
  if (bytes.length > MAX_SDK_HEIC_INPUT_BYTES) {
    throw new StagingHeicUploadError("input-too-large");
  }
  const format = portablePhotoFormat(bytes);
  if (format && bytes.length <= STAGING_PHOTO_BUCKET_BYTES) {
    return { bytes, format };
  }
  // Pilot only: when the browser can decode a picked JPEG locally, send its
  // bounded derivative instead of the oversized original. Other formats keep
  // the existing path; a browser HEIC is not assumed to be decodable.
  if (platform === "web" && format === jpeg && convertWebJpeg) {
    if (!isBoundedImageSize(asset.width, asset.height)) throw new StagingHeicUploadError("unsafe-input");
    try {
      const converted = await catalogReadWithDeadline(
        (signal) => convertWebJpeg(bytes, signal), conversionDeadlineMs ?? POST_PHOTO_CONVERSION_DEADLINE_MS,
      );
      if (!looksLikeJpeg(converted) || converted.length > STAGING_PHOTO_BUCKET_BYTES) throw Error("Invalid JPEG");
      return { bytes: converted, format: jpeg };
    } catch (error) {
      throw new StagingHeicUploadError(error instanceof CatalogReadDeadlineError
        ? "conversion-timeout" : "web-jpeg-resize-failed");
    }
  }
  // A large ordinary JPEG can use the same bounded, on-device conversion as
  // HEIC. Do not flatten transparency or animation in PNG/WebP automatically.
  if (format && (format !== jpeg || platform !== "ios")) {
    throw new StagingHeicUploadError("bucket-size-limit");
  }
  if (!format && !hasHeicFileType(bytes)) {
    throw new StagingHeicUploadError("unrecognized-format");
  }
  if (platform !== "ios") {
    throw new StagingHeicUploadError("heic-platform-unsupported");
  }
  if (!asset.uri.startsWith("file://") || !isBoundedImageSize(asset.width, asset.height)) {
    throw new StagingHeicUploadError("unsafe-input");
  }
  try {
    // Native conversion may finish after the local wait ends. A late result
    // belongs to the abandoned attempt and must never reach Storage.
    const converted = conversionDeadlineMs === undefined
      ? await convertOnIphone(asset.uri)
      : await catalogReadWithDeadline(() => convertOnIphone(asset.uri), conversionDeadlineMs);
    if (!looksLikeJpeg(converted) || converted.length > STAGING_PHOTO_BUCKET_BYTES) throw new Error("Invalid JPEG");
    return { bytes: converted, format: jpeg };
  } catch (error) {
    if (error instanceof CatalogReadDeadlineError) {
      throw new StagingHeicUploadError("conversion-timeout");
    }
    // Don't leak local URI/system errors, and never upload the unconverted original.
    if (format === jpeg) throw new StagingHeicUploadError("jpeg-resize-failed");
    throw new StagingHeicUploadError("heic-conversion-failed");
  }
}
