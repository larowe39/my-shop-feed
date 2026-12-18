import { getListingPhotoFormat } from "./listingDraft.ts";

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
const stillHevcBrands = new Set(["heic", "heix"]);
const excludedBrands = new Set(["msf1", "hevc", "hevx", "avif", "avis"]);
const jpeg = { extension: "jpg", contentType: "image/jpeg" } as const;

export class StagingHeicUploadError extends Error {}

export function isStagingPhotoUpload(url?: string) {
  return url === "https://vmyxehlsuxkgfebbbzmv.supabase.co" ||
    url === "https://vmyxehlsuxkgfebbbzmv.supabase.co/";
}

function codeAt(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

function hasHeicFileType(bytes: Uint8Array): boolean {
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

export async function prepareStagingListingPhoto(
  asset: PhotoAsset, bytes: Uint8Array, contentType: string | null, platform: string,
  convertOnIphone: (uri: string) => Promise<Uint8Array>,
) {
  const format = getListingPhotoFormat(asset, contentType);
  const hintedHeic = format?.extension === "heic" || format?.extension === "heif" ||
    /\.hei[cf]$/i.test(asset.fileName ?? asset.uri.split(/[?#]/, 1)[0]) ||
    /^image\/hei[cf](?:;|$)/i.test(contentType ?? "");
  const isHeic = hasHeicFileType(bytes);
  const hasIsoMediaHeader = bytes.length >= 12 && codeAt(bytes, 4) === "ftyp";
  if (!format || bytes.length === 0) throw new StagingHeicUploadError("Choose a supported photo.");
  if (bytes.length > MAX_SDK_HEIC_INPUT_BYTES) {
    throw new StagingHeicUploadError("This photo is too large. Choose a smaller copy.");
  }
  if (!isHeic && !hintedHeic && !hasIsoMediaHeader) {
    if (bytes.length > STAGING_PHOTO_BUCKET_BYTES) throw new StagingHeicUploadError("Choose a photo under 5 MB.");
    return { bytes, format };
  }
  // The iPhone picker is allowed to hand back JPEG bytes with the original HEIC filename.
  if (hintedHeic && looksLikeJpeg(bytes)) {
    if (bytes.length > STAGING_PHOTO_BUCKET_BYTES) throw new StagingHeicUploadError("Choose a photo under 5 MB.");
    return { bytes, format: jpeg };
  }
  if (!isHeic) {
    throw new StagingHeicUploadError("This photo couldn’t be opened. Choose a JPEG or PNG copy.");
  }
  if (platform !== "ios") {
    throw new StagingHeicUploadError("To upload this HEIC photo, use the iPhone app or choose a JPEG or PNG copy.");
  }
  if (!asset.uri.startsWith("file://") || !isBoundedImageSize(asset.width, asset.height)) {
    throw new StagingHeicUploadError("Choose a smaller copy of this photo, or export it as JPEG.");
  }
  try {
    const converted = await convertOnIphone(asset.uri);
    if (!looksLikeJpeg(converted) || converted.length > STAGING_PHOTO_BUCKET_BYTES) throw new Error("Invalid JPEG");
    return { bytes: converted, format: jpeg };
  } catch {
    // Don't leak local URI/system errors, and never upload the unconverted original.
    throw new StagingHeicUploadError("Couldn’t convert this iPhone photo. Choose a JPEG or PNG copy.");
  }
}
