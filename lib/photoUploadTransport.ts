export class PhotoUploadTransferError extends Error {
  readonly phase: "read" | "storage";
  readonly status?: number;
  readonly preparedMime?: string;
  readonly confirmationUnknown: boolean;
  constructor(phase: "read" | "storage", status?: number, preparedMime?: string, confirmationUnknown = false) {
    super(phase === "read" ? "Could not read the selected photo" : "Storage did not accept the photo");
    this.phase = phase;
    this.status = status;
    this.preparedMime = preparedMime;
    this.confirmationUnknown = confirmationUnknown;
  }
}

export const PHOTO_STORAGE_RECEIPT_DEADLINE_MS = 25_000;

// This SDK version cannot pass a cancellation signal to Storage.upload.
// End the wait without claiming the upload was canceled or repeating it.
export async function waitForPhotoStorageReceipt<T>(
  response: PromiseLike<T>, mime: string, timeout = PHOTO_STORAGE_RECEIPT_DEADLINE_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const expired = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new PhotoUploadTransferError("storage", undefined, mime, true)), timeout);
    });
    return await Promise.race([Promise.resolve(response), expired]);
  } finally {
    clearTimeout(timer);
  }
}

export function photoStorageStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const source = error as { statusCode?: unknown; status?: unknown; originalError?: unknown };
  const nested = source.originalError && typeof source.originalError === "object"
    ? source.originalError as { status?: unknown; statusCode?: unknown } : undefined;
  for (const raw of [source.status, source.statusCode, nested?.status, nested?.statusCode]) {
    const value = typeof raw === "number" ? raw : typeof raw === "string" && /^[45]\d\d$/.test(raw) ? Number(raw) : 0;
    if (Number.isInteger(value) && value >= 400 && value <= 599) return value;
  }
  return undefined;
}

export function preferNativePhotoFile(platform: string, uri: string): boolean {
  return platform !== "web" && /^(?:file|content):\/\//.test(uri);
}

export function photoUploadBody(bytes: Uint8Array): ArrayBuffer {
  if (bytes.buffer instanceof ArrayBuffer && byteCoversBuffer(bytes)) return bytes.buffer;
  // Copy just the selected bytes, not the unrelated contents of a larger
  // backing buffer. Send a real ArrayBuffer to native Storage requests.
  return Uint8Array.from(bytes).buffer;
}

function byteCoversBuffer(bytes: Uint8Array) {
  return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
}

// Recovery tips describe the next safe action, not a guessed server cause.
// Only call this after the photo upload failed before any post row insert.
export function photoUploadNextStep(
  error: unknown, { staging, jpeg }: { staging: boolean; jpeg: boolean },
): string | null {
  if (!(error instanceof PhotoUploadTransferError) || error.phase !== "storage") return null;
  if (error.confirmationUnknown) return "Give the upload a moment before trying again. You don’t need to retype the caption.";
  const status = error.status;
  const sentJpeg = error.preparedMime ? error.preparedMime === "image/jpeg" : jpeg;
  if (status === 400 && staging) {
    return sentJpeg ? "Keep this draft. Note the error number and approximate time so Staging can be checked."
      : "Try a JPEG copy once. If it is rejected too, keep this draft and note the error number and time.";
  }
  if (status === 400 || status === 415) {
    return sentJpeg ? "Keep this draft. Try a different photo or a smaller JPEG copy."
      : "Try a JPEG copy of the same photo. You don't need to retype your caption.";
  }
  if (status === 413) return "Choose a smaller copy of the post photo. Your caption and product details will stay in this draft.";
  if (status === 401) return "Check that you're signed in before trying again. Keep this draft open if you can.";
  if (status === 403) return "Keep this draft. Ask for help checking upload access before trying again.";
  if (status === 429) return "Wait a moment before trying again. You don't need to choose the photo again.";
  if (typeof status === "number" && status >= 500 && status <= 599) {
    return "Try again later with this same draft. You don't need to choose the photo again.";
  }
  return null;
}
