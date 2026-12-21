import { catalogReadWithDeadline } from "./catalogReadDeadline";
import { Platform } from "react-native";
import { getListingPhotoFormat } from "./listingDraft";
import {
  isStagingPhotoUpload, MAX_SDK_HEIC_INPUT_BYTES, POST_PHOTO_CONVERSION_DEADLINE_MS,
  prepareStagingListingPhoto, StagingHeicUploadError,
} from "./stagingHeicUpload";
import { PRODUCT_BUCKET, supabase } from "./supabase";
import { PhotoUploadTransferError, photoStorageStatus, photoUploadBody, preferNativePhotoFile, waitForPhotoStorageReceipt } from "./photoUploadTransport";

const PUBLISH_PHOTO_READ_DEADLINE_MS = 12_000;

export type PickedListingPhoto = {
  uri: string; fileName?: string | null; mimeType?: string | null;
  width?: number; height?: number; fileSize?: number;
};

export async function storeListingPhoto(
  selected: PickedListingPhoto, ownerId: string, isCurrentOwner: () => boolean,
  cacheControl = "3600", onProgress?: (phase: "preparing" | "uploading") => void,
  requireTimelyReceipt = false,
): Promise<{ path: string; locator: string }> {
  if (!isCurrentOwner()) throw new Error("Photo owner changed before upload");
  const privateStage = isStagingPhotoUpload(process.env.EXPO_PUBLIC_SUPABASE_URL);
  if (privateStage && (selected.fileSize ?? 0) > MAX_SDK_HEIC_INPUT_BYTES) {
    throw new StagingHeicUploadError("input-too-large");
  }
  let picked: { raw: Uint8Array; contentType: string | null };
  const readPhoto = async (signal?: AbortSignal) => {
    if (preferNativePhotoFile(Platform.OS, selected.uri)) {
      const { File } = await import("expo-file-system");
      if (signal?.aborted || !isCurrentOwner()) throw new PhotoUploadTransferError("read");
      const file = new File(selected.uri);
      if (privateStage && (file.size ?? 0) > MAX_SDK_HEIC_INPUT_BYTES) {
        throw new StagingHeicUploadError("input-too-large");
      }
      return { contentType: file.type || null, raw: await file.bytes() };
    }
    const fileRes = await fetch(selected.uri, signal ? { signal } : undefined);
    if (!fileRes.ok && fileRes.status !== 0) throw new PhotoUploadTransferError("read");
    if (privateStage && Number(fileRes.headers.get("content-length")) > MAX_SDK_HEIC_INPUT_BYTES) {
      throw new StagingHeicUploadError("input-too-large");
    }
    return { contentType: fileRes.headers.get("content-type"), raw: new Uint8Array(await fileRes.arrayBuffer()) };
  };
  try {
    // iOS file reads themselves may not cancel. Do not use late bytes to
    // start a Storage upload after the owner's Publish wait has ended.
    picked = requireTimelyReceipt ? await catalogReadWithDeadline(readPhoto, PUBLISH_PHOTO_READ_DEADLINE_MS) : await readPhoto();
  } catch (error) {
    if (error instanceof StagingHeicUploadError) throw error;
    throw new PhotoUploadTransferError("read");
  }
  const { raw, contentType } = picked;
  const prepared = privateStage
    ? await prepareStagingListingPhoto(selected, raw, Platform.OS, async (uri) => {
        if (!isCurrentOwner()) throw new Error("Photo owner changed before conversion");
        onProgress?.("preparing");
        const { convertIphoneListingPhotoToJpeg } = await import("./iphoneHeicConverter");
        return convertIphoneListingPhotoToJpeg(uri);
      }, requireTimelyReceipt ? POST_PHOTO_CONVERSION_DEADLINE_MS : undefined,
      Platform.OS === "web" && process.env.EXPO_PUBLIC_PENCHANT_STAGING_WEB_JPEG_DERIVATIVE === "1"
        ? async (bytes, signal) => {
          if (!isCurrentOwner() || signal.aborted) throw new Error("Photo preparation cancelled");
          onProgress?.("preparing");
          const { webJpegDerivative } = await import("./webJpegDerivative");
          const copy = await webJpegDerivative(new Blob([Uint8Array.from(bytes)], { type: "image/jpeg" }), signal);
          if (!isCurrentOwner() || signal.aborted) throw new Error("Photo preparation cancelled");
          return new Uint8Array(await copy.blob.arrayBuffer());
        } : undefined)
    : { bytes: raw, format: getListingPhotoFormat(selected, contentType) };
  const { bytes: fileData, format } = prepared;
  if (!format) throw new Error("Unsupported photo format");
  if (!fileData.byteLength) throw new PhotoUploadTransferError("read");
  if (!isCurrentOwner()) throw new Error("Photo owner changed before upload");

  const path = `${ownerId}/${Date.now()}-${Math.random().toString(16).slice(2)}.${format.extension}`;
  const bucket = supabase.storage.from(PRODUCT_BUCKET);
  onProgress?.("uploading");
  const response = bucket.upload(path, photoUploadBody(fileData), {
    contentType: format.contentType,
    cacheControl,
    upsert: false,
  });
  const { error } = requireTimelyReceipt ? await waitForPhotoStorageReceipt(response, format.contentType) : await response;
  if (error) throw new PhotoUploadTransferError("storage", photoStorageStatus(error), format.contentType);

  const { data } = bucket.getPublicUrl(path);
  if (!data.publicUrl) throw new Error("Photo URL was not available");
  return { path, locator: data.publicUrl };
}
