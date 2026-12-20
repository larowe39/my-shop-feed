import type { LocalRetailBarcodeRead } from "./barcodePhotoSourceSize";

// Metro selects the iOS implementation only on iPhone. Other platforms
// keep the manual barcode field without bundling the native image reader.
export const inspectPickedIphoneBarcode: (
  uri: string, size: { width: number; height: number }, signal?: AbortSignal,
) => Promise<LocalRetailBarcodeRead> = async () => ({ printedCodes: [] });
