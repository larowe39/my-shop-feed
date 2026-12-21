import { isBoundedImageSize, MAX_SDK_HEIC_INPUT_BYTES } from "./stagingHeicUpload";

const maxSide = 1600;
const maxCopyBytes = 4 * 1024 * 1024;

function assertActive(signal: AbortSignal) {
  if (signal.aborted) throw new Error("Photo copy cancelled");
}

// The caller supplies local bytes. This encoder never fetches or uploads a photo.
export async function webJpegDerivative(input: Blob, signal: AbortSignal) {
  assertActive(signal);
  if (typeof createImageBitmap !== "function") throw new Error("Local JPEG copy unavailable");
  if (input.size < 6 || input.size > MAX_SDK_HEIC_INPUT_BYTES) throw new Error("JPEG size outside local limits");
  const marker = new Uint8Array(await input.slice(0, 3).arrayBuffer());
  if (marker[0] !== 255 || marker[1] !== 216 || marker[2] !== 255) throw new Error("Expected JPEG bytes");
  assertActive(signal);
  const bitmap = await createImageBitmap(input);
  try {
    assertActive(signal);
    if (!isBoundedImageSize(bitmap.width, bitmap.height)) throw new Error("Photo dimensions outside local limits");
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("A JPEG copy isn’t available in this browser");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const output = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("JPEG copy unavailable")), "image/jpeg", 0.78));
    assertActive(signal);
    if (output.type !== "image/jpeg" || output.size < 6 || output.size > maxCopyBytes) throw new Error("JPEG copy too large");
    return { blob: output, width: canvas.width, height: canvas.height };
  } finally {
    bitmap.close();
  }
}
