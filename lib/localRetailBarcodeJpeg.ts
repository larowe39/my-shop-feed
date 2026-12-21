import { catalogTradeItemForms } from "./catalogTradeItemCode.ts";

const MAX_PREPARED_JPEG_BYTES = 3 * 1024 * 1024;
const MAX_PIXELS = 2_000_000;

// Phone navigation and background events need a JS turn to deliver the
// cancellation. A resolved promise alone only yields to microtasks.
const letAppHandleCancellation = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function scanPreparedRetailJpeg(
  bytes: Uint8Array, signal?: AbortSignal,
): Promise<{ printedCodes: string[] }> {
  const empty = { printedCodes: [] };
  if (signal?.aborted || bytes.length < 4 || bytes.length > MAX_PREPARED_JPEG_BYTES ||
      bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return empty;
  try {
    const [jpeg, zxing] = await Promise.all([import("jpeg-js"), import("@zxing/library")]);
    if (signal) await letAppHandleCancellation();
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
    const codes = new Set<string>();
    const collect = (plane: Uint8ClampedArray, columns: number, rows: number) => {
      const image = new zxing.RGBLuminanceSource(plane, columns, rows);
      const bandWidth = Math.ceil(columns * 0.58);
      const bandHeight = Math.ceil(rows * 0.58);
      // A one-dimensional decoder returns the first readable symbol. Check
      // four bounded overlapping regions too, so two retail labels don't
      // quietly become a single product suggestion.
      const regions = [
        [0, 0, columns, rows], [0, 0, bandWidth, rows], [columns - bandWidth, 0, bandWidth, rows],
        [0, 0, columns, bandHeight], [0, rows - bandHeight, columns, bandHeight],
      ];
      for (const [left, top, w, h] of regions) {
        if (codes.size >= 2 || signal?.aborted) return;
        if (w < 95 || h < 8) continue;
        try {
          const bitmap = new zxing.BinaryBitmap(new zxing.HybridBinarizer(image.crop(left, top, w, h)));
          // UPC-A uses the zero-prefixed EAN-13 representation. Avoid the
          // generic dispatcher, which can log failures and accept other codes.
          const code = new zxing.EAN13Reader().decode(bitmap).getText();
          if (catalogTradeItemForms(code).length) codes.add(code);
        } catch { /* This region has no readable retail code. */ }
      }
    };
    collect(luminance, width, height);
    if (signal && !signal.aborted) await letAppHandleCancellation();
    if (codes.size < 2 && !signal?.aborted) {
      // One bounded quarter-turn also handles vertical printed labels, even
      // when a different horizontal barcode was already found in this photo.
      const quarterTurn = new Uint8ClampedArray(luminance.length);
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) quarterTurn[col * height + (height - 1 - row)] = luminance[row * width + col];
      }
      collect(quarterTurn, height, width);
    }
    return signal?.aborted ? empty : { printedCodes: [...codes] };
  } catch {
    return empty;
  }
}
