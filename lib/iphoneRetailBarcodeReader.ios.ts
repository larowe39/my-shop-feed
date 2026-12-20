import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { BARCODE_SAMPLE_SIDE, scanTemporaryRetailSample } from "./temporaryRetailBarcodeSample";

import { isBarcodeSourceTooLarge, type LocalRetailBarcodeRead } from "./barcodePhotoSourceSize";

// Only call from an explicitly requested on-device review. The prepared
// sample is disposable; it is not the selected photo or the posted image.
export async function inspectPickedIphoneBarcode(
  uri: string, size: { width: number; height: number }, signal?: AbortSignal,
): Promise<LocalRetailBarcodeRead> {
  let sourceTooLarge = false;
  const result = await scanTemporaryRetailSample({ sourceUri: uri, cacheDirectory: Paths.cache.uri, signal,
    makeSample: async (sourceUri, live) => {
      const { width, height } = size;
      if (live?.aborted || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
          width < 1 || height < 1) return null;
      const original = new File(sourceUri);
      const bytes = original.size;
      if (!original.exists || !bytes) return null;
      if (isBarcodeSourceTooLarge({ width, height, fileSize: bytes })) {
        sourceTooLarge = true;
        return null;
      }
      const source = ImageManipulator.manipulate(sourceUri);
      try {
        if (Math.max(width, height) > BARCODE_SAMPLE_SIDE) {
          source.resize(width >= height ? { width: BARCODE_SAMPLE_SIDE } : { height: BARCODE_SAMPLE_SIDE });
        }
        const image = await source.renderAsync();
        try {
          if (live?.aborted || Math.max(image.width, image.height) > BARCODE_SAMPLE_SIDE) return null;
          const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
          const file = new File(result.uri);
          return {
            uri: result.uri, width: result.width, height: result.height, size: file.size ?? 0,
            read: () => file.bytes(),
            remove: () => { if (file.exists) file.delete(); },
          };
        } finally {
          image.release();
        }
      } finally {
        source.release();
      }
    },
  });
  return sourceTooLarge && !signal?.aborted ? { printedCodes: [], sourceTooLarge: true } : result;
}
