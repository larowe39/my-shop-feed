import { Platform } from "react-native";
import { getListingPhotoFormat } from "./listingDraft";
import {
  isStagingPhotoUpload, MAX_SDK_HEIC_INPUT_BYTES,
  prepareStagingListingPhoto, StagingHeicUploadError,
} from "./stagingHeicUpload";
import { PRODUCT_BUCKET, supabase } from "./supabase";

export type PickedListingPhoto = {
  uri: string; fileName?: string | null; mimeType?: string | null;
  width?: number; height?: number; fileSize?: number;
};

export async function storeListingPhoto(
  selected: PickedListingPhoto, ownerId: string, isCurrentOwner: () => boolean, cacheControl = "3600",
): Promise<{ path: string; locator: string }> {
  if (!isCurrentOwner()) throw new Error("Photo owner changed before upload");
  const privateStage = isStagingPhotoUpload(process.env.EXPO_PUBLIC_SUPABASE_URL);
  if (privateStage && (selected.fileSize ?? 0) > MAX_SDK_HEIC_INPUT_BYTES) {
    throw new StagingHeicUploadError("This photo is too large. Choose a smaller copy.");
  }
  const fileRes = await fetch(selected.uri);
  if (!fileRes.ok && fileRes.status !== 0) throw new Error("Photo could not be opened");
  if (privateStage && Number(fileRes.headers.get("content-length")) > MAX_SDK_HEIC_INPUT_BYTES) {
    throw new StagingHeicUploadError("This photo is too large. Choose a smaller copy.");
  }
  const contentType = fileRes.headers.get("content-type");
  const raw = new Uint8Array(await fileRes.arrayBuffer());
  const prepared = privateStage
    ? await prepareStagingListingPhoto(selected, raw, contentType, Platform.OS, async (uri) => {
        const { convertIphoneListingPhotoToJpeg } = await import("./iphoneHeicConverter");
        return convertIphoneListingPhotoToJpeg(uri);
      })
    : { bytes: raw, format: getListingPhotoFormat(selected, contentType) };
  const { bytes: fileData, format } = prepared;
  if (!format) throw new Error("Unsupported photo format");
  if (!fileData.byteLength) throw new Error("Photo was empty");
  if (!isCurrentOwner()) throw new Error("Photo owner changed before upload");

  const path = `${ownerId}/${Date.now()}-${Math.random().toString(16).slice(2)}.${format.extension}`;
  const bucket = supabase.storage.from(PRODUCT_BUCKET);
  const { error } = await bucket.upload(path, fileData, {
    contentType: format.contentType,
    cacheControl,
    upsert: false,
  });
  if (error) throw error;

  const { data } = bucket.getPublicUrl(path);
  if (!data.publicUrl) throw new Error("Photo URL was not available");
  return { path, locator: data.publicUrl };
}
