import { Platform } from "react-native";
import { getListingPhotoFormat } from "./listingDraft";
import {
  isStagingPhotoUpload, MAX_SDK_HEIC_INPUT_BYTES,
  prepareStagingListingPhoto, StagingHeicUploadError,
} from "./stagingHeicUpload";
import { PRODUCT_BUCKET, supabase } from "./supabase";
import { PhotoUploadTransferError, photoStorageStatus, photoUploadBody, preferNativePhotoFile } from "./photoUploadTransport";

export type PickedListingPhoto = {
  uri: string; fileName?: string | null; mimeType?: string | null;
  width?: number; height?: number; fileSize?: number;
};

export async function storeListingPhoto(
  selected: PickedListingPhoto, ownerId: string, isCurrentOwner: () => boolean,
  cacheControl = "3600", onProgress?: (phase: "preparing" | "uploading") => void,
): Promise<{ path: string; locator: string }> {
  if (!isCurrentOwner()) throw new Error("Photo owner changed before upload");
  const privateStage = isStagingPhotoUpload(process.env.EXPO_PUBLIC_SUPABASE_URL);
  if (privateStage && (selected.fileSize ?? 0) > MAX_SDK_HEIC_INPUT_BYTES) {
    throw new StagingHeicUploadError("This photo is too large. Choose a smaller copy.");
  }
  let raw: Uint8Array;
  let contentType: string | null;
  try {
    if (preferNativePhotoFile(Platform.OS, selected.uri)) {
      const { File } = await import("expo-file-system");
      const file = new File(selected.uri);
      if (privateStage && (file.size ?? 0) > MAX_SDK_HEIC_INPUT_BYTES) {
        throw new StagingHeicUploadError("This photo is too large. Choose a smaller copy.");
      }
      contentType = file.type || null;
      raw = await file.bytes();
    } else {
      const fileRes = await fetch(selected.uri);
      if (!fileRes.ok && fileRes.status !== 0) throw new PhotoUploadTransferError("read");
      if (privateStage && Number(fileRes.headers.get("content-length")) > MAX_SDK_HEIC_INPUT_BYTES) {
        throw new StagingHeicUploadError("This photo is too large. Choose a smaller copy.");
      }
      contentType = fileRes.headers.get("content-type");
      raw = new Uint8Array(await fileRes.arrayBuffer());
    }
  } catch (error) {
    if (error instanceof StagingHeicUploadError) throw error;
    throw new PhotoUploadTransferError("read");
  }
  const prepared = privateStage
    ? await prepareStagingListingPhoto(selected, raw, Platform.OS, async (uri) => {
        if (!isCurrentOwner()) throw new Error("Photo owner changed before conversion");
        onProgress?.("preparing");
        const { convertIphoneListingPhotoToJpeg } = await import("./iphoneHeicConverter");
        return convertIphoneListingPhotoToJpeg(uri);
      })
    : { bytes: raw, format: getListingPhotoFormat(selected, contentType) };
  const { bytes: fileData, format } = prepared;
  if (!format) throw new Error("Unsupported photo format");
  if (!fileData.byteLength) throw new PhotoUploadTransferError("read");
  if (!isCurrentOwner()) throw new Error("Photo owner changed before upload");

  const path = `${ownerId}/${Date.now()}-${Math.random().toString(16).slice(2)}.${format.extension}`;
  const bucket = supabase.storage.from(PRODUCT_BUCKET);
  onProgress?.("uploading");
  const { error } = await bucket.upload(path, photoUploadBody(fileData), {
    contentType: format.contentType,
    cacheControl,
    upsert: false,
  });
  if (error) throw new PhotoUploadTransferError("storage", photoStorageStatus(error), format.contentType);

  const { data } = bucket.getPublicUrl(path);
  if (!data.publicUrl) throw new Error("Photo URL was not available");
  return { path, locator: data.publicUrl };
}
