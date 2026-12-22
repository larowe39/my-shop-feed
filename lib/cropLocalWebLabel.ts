import { inspectWebLabelImage } from "./readLocalWebLabel.ts";

export type WebLabelCrop = Readonly<{ left: number; top: number; width: number; height: number }>;
export const DEFAULT_WEB_LABEL_CROP: WebLabelCrop = { left: 10, top: 12, width: 80, height: 76 };
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_CROP_SIDE = 1440;
const MIN_CROP_PERCENT = 12;

export function normalizeWebLabelCrop(area: WebLabelCrop): WebLabelCrop | null {
  if (![area.left, area.top, area.width, area.height].every(Number.isFinite)) return null;
  const bounded = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value)));
  const left = bounded(area.left, 0, 100 - MIN_CROP_PERCENT);
  const top = bounded(area.top, 0, 100 - MIN_CROP_PERCENT);
  return {
    left, top, width: bounded(area.width, MIN_CROP_PERCENT, 100 - left),
    height: bounded(area.height, MIN_CROP_PERCENT, 100 - top),
  };
}

export async function canPreviewLabelCrop(blob: Blob): Promise<boolean> {
  if (typeof Blob === "undefined" || !(blob instanceof Blob) || blob.size > MAX_BYTES) return false;
  try {
    return Boolean(inspectWebLabelImage(new Uint8Array(await blob.arrayBuffer()), blob.type));
  } catch { return false; }
}

// Create an entirely separate, metadata-free bitmap. Never mutate the picked
// post photo and never pass its uncropped bytes to the text recognizer.
export async function cropLocalWebLabel(blob: Blob, area: WebLabelCrop, signal: AbortSignal): Promise<Blob | null> {
  const region = normalizeWebLabelCrop(area);
  if (!region || signal.aborted || typeof createImageBitmap !== "function" ||
      typeof document === "undefined" || !await canPreviewLabelCrop(blob) || signal.aborted) return null;
  let image: ImageBitmap | undefined;
  try {
    image = await createImageBitmap(blob, { imageOrientation: "from-image" });
    if (signal.aborted || image.width * image.height > 8_000_000) return null;
    const x = Math.floor(image.width * region.left / 100);
    const y = Math.floor(image.height * region.top / 100);
    const width = Math.max(1, Math.floor(image.width * region.width / 100));
    const height = Math.max(1, Math.floor(image.height * region.height / 100));
    const scale = Math.min(1, MAX_CROP_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(width * scale);
    canvas.height = Math.floor(height * scale);
    if (canvas.width < 32 || canvas.height < 32) return null;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, x, y, width, height, 0, 0, canvas.width, canvas.height);
    const cropped = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    canvas.width = canvas.height = 1;
    return !signal.aborted && cropped && cropped.size <= MAX_BYTES ? cropped : null;
  } catch {
    return null;
  } finally {
    image?.close();
  }
}
