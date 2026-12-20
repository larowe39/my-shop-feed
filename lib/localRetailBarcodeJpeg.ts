import { catalogTradeItemForms } from "./catalogTradeItemCode.ts";

const MAX_PREPARED_JPEG_BYTES = 3 * 1024 * 1024;
const MAX_PIXELS = 2_000_000;

export async function scanPreparedRetailJpeg(
  bytes: Uint8Array, signal?: AbortSignal,
): Promise<{ printedCodes: string[] }> {
  const empty = { printedCodes: [] };
  if (signal?.aborted || bytes.length < 4 || bytes.length > MAX_PREPARED_JPEG_BYTES ||
      bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return empty;
  try {
    const [jpeg, zxing] = await Promise.all([import("jpeg-js"), import("@zxing/library")]);
    if (signal?.aborted) return empty;
    const decoded = jpeg.decode(bytes, {
      useTArray: true, formatAsRGBA: true, tolerantDecoding: false,
      maxResolutionInMP: 2, maxMemoryUsageInMB: 48,
    });
    const { width, height, data } = decoded;
    if (width <= 0 || height <= 0 || width * height > MAX_PIXELS || data.length !== width * height * 4 ||
        signal?.aborted) return empty;

    const luminance = new Uint8ClampedArray(width * height);
    for (let i = 0; i < luminance.length; i++) {
      const offset = i * 4;
      luminance[i] = (306 * data[offset] + 601 * data[offset + 1] + 117 * data[offset + 2]) >> 10;
    }
    const bitmap = new zxing.BinaryBitmap(new zxing.HybridBinarizer(new zxing.RGBLuminanceSource(luminance, width, height)));
    // UPC-A uses the zero-prefixed EAN-13 representation. The generic
    // dispatcher can log failed attempts and can accept unrelated formats.
    const code = new zxing.EAN13Reader().decode(bitmap).getText();
    return catalogTradeItemForms(code).length && !signal?.aborted ? { printedCodes: [code] } : empty;
  } catch {
    return empty;
  }
}
