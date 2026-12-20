// Metro selects the iOS implementation only on iPhone. Other platforms
// keep the manual barcode field without bundling the native image reader.
export const inspectPickedIphoneBarcode: (
  uri: string, size: { width: number; height: number }, signal?: AbortSignal,
) => Promise<{ printedCodes: string[] }> = async () => ({ printedCodes: [] });
