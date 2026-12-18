import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { isBoundedImageSize, STAGING_PHOTO_MAX_SIDE } from "./stagingHeicUpload";

export async function convertIphoneListingPhotoToJpeg(uri: string): Promise<Uint8Array> {
  if (!uri.startsWith("file://")) throw new Error("Expected an on-device photo");
  const source = ImageManipulator.manipulate(uri);
  let generated: File | undefined;
  try {
    const image = await source.renderAsync();
    try {
      if (!isBoundedImageSize(image.width, image.height)) throw new Error("Photo is too large");
      const encode = async (value: Pick<typeof image, "saveAsync">) => {
        const result = await value.saveAsync({ format: SaveFormat.JPEG, compress: 0.84 });
        if (result.uri === uri || !result.uri.startsWith(Paths.cache.uri + (Paths.cache.uri.endsWith("/") ? "" : "/"))) {
          throw new Error("Expected a new cache file");
        }
        generated = new File(result.uri);
        if (Math.max(result.width, result.height) > STAGING_PHOTO_MAX_SIDE) throw new Error("Photo is too large");
        return await generated.bytes();
      };
      if (Math.max(image.width, image.height) <= STAGING_PHOTO_MAX_SIDE) return await encode(image);

      const scaler = ImageManipulator.manipulate(image);
      try {
        scaler.resize(image.width >= image.height
          ? { width: STAGING_PHOTO_MAX_SIDE }
          : { height: STAGING_PHOTO_MAX_SIDE });
        const resized = await scaler.renderAsync();
        try {
          return await encode(resized);
        } finally {
          resized.release();
        }
      } finally {
        scaler.release();
      }
    } finally {
      image.release();
    }
  } finally {
    source.release();
    if (generated?.exists) generated.delete();
  }
}
