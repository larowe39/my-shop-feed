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
    const read = (plane: Uint8ClampedArray, columns: number, rows: number) => {
      try {
        const bitmap = new zxing.BinaryBitmap(new zxing.HybridBinarizer(new zxing.RGBLuminanceSource(plane, columns, rows)));
        // UPC-A uses the zero-prefixed EAN-13 representation. Avoid the
        // generic dispatcher, which can log failures and accept other codes.
        const code = new zxing.EAN13Reader().decode(bitmap).getText();
        return catalogTradeItemForms(code).length ? code : null;
      } catch {
        return null;
      }
    };
    let code = read(luminance, width, height);
    if (!code && !signal?.aborted) {
      // One bounded quarter-turn also handles a vertical printed label.
      // Operate on the grayscale buffer, not the selected file or its pixels on disk.
      const quarterTurn = new Uint8ClampedArray(luminance.length);
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) quarterTurn[col * height + (height - 1 - row)] = luminance[row * width + col];
      }
      code = read(quarterTurn, height, width);
    }
    return code && !signal?.aborted ? { printedCodes: [code] } : empty;
  } catch {
    return empty;
  }
}
