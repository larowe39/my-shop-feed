export type BrowserLabelBitmap = Readonly<{
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}>;

export const LOCAL_BITMAP_DECODE_DEADLINE_MS = 8_000;
type BitmapAttempt =
  | { state: "decoded"; bitmap: ImageBitmap }
  | { state: "failed" | "stopped" };

// createImageBitmap cannot be directly cancelled. Settle the caller's
// request on abort/deadline and close any late native bitmap without letting
// a second decoder race the still-pending first attempt.
function attemptLocalBitmap(blob: Blob, signal: AbortSignal): Promise<BitmapAttempt> {
  return new Promise(resolve => {
    let settled = false;
    let timeout: ReturnType<typeof setTimeout>;
    const stop = () => finish({ state: "stopped" });
    const finish = (result: BitmapAttempt) => {
      if (settled) {
        if (result.state === "decoded") result.bitmap.close();
        return;
      }
      settled = true;
      clearTimeout(timeout);
      signal.removeEventListener("abort", stop);
      resolve(result);
    };
    timeout = setTimeout(stop, LOCAL_BITMAP_DECODE_DEADLINE_MS);
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) return stop();
    try {
      void Promise.resolve(createImageBitmap(blob, { imageOrientation: "from-image" })).then(
        bitmap => finish({ state: "decoded", bitmap }),
        () => finish({ state: "failed" }),
      );
    } catch { finish({ state: "failed" }); }
  });
}

// Caller validates headers and byte limits before decode. No remote URL is
// accepted: the fallback uses a short-lived URL backed by the picked Blob.
export async function decodeBrowserLabelBitmap(
  blob: Blob, signal: AbortSignal, allowElementFallback = false,
): Promise<BrowserLabelBitmap | null> {
  if (signal.aborted) return null;
  if (typeof createImageBitmap === "function") {
    const attempt = await attemptLocalBitmap(blob, signal);
    if (attempt.state === "decoded") {
      const bitmap = attempt.bitmap;
      if (signal.aborted || !bitmap.width || !bitmap.height) { bitmap.close(); return null; }
      let released = false;
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => {
        if (!released) { released = true; bitmap.close(); }
      } };
    }
    if (attempt.state === "stopped" || signal.aborted || !allowElementFallback) return null;
  }
  if (!allowElementFallback || signal.aborted || typeof Image === "undefined" ||
      typeof URL.createObjectURL !== "function") return null;
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const element = new Image();
    let done = false;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      URL.revokeObjectURL(url);
      element.removeAttribute("src");
    };
    let timeout: ReturnType<typeof setTimeout>;
    const finish = (value: BrowserLabelBitmap | null) => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      element.onload = element.onerror = null;
      if (!value) release();
      resolve(value);
    };
    const cancel = () => finish(null);
    element.onload = () => {
      if (signal.aborted || !element.naturalWidth || !element.naturalHeight) return cancel();
      finish({ source: element, width: element.naturalWidth, height: element.naturalHeight, release });
    };
    element.onerror = cancel;
    timeout = setTimeout(cancel, 10_000);
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) return cancel();
    element.src = url;
  });
}

// Canvas encoders can also leave their callback pending. Stop waiting on
// abort/timeout; late bytes are ignored and never reach a post or lookup.
export const LOCAL_CANVAS_ENCODE_DEADLINE_MS = 8_000;
export function encodeLocalCanvas(
  canvas: HTMLCanvasElement, signal: AbortSignal, type: "image/jpeg" | "image/png", quality?: number,
): Promise<Blob | null> {
  return new Promise(resolve => {
    if (signal.aborted) return resolve(null);
    let settled = false;
    let timer: ReturnType<typeof setTimeout>;
    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      resolve(signal.aborted ? null : blob);
    };
    const stop = () => finish(null);
    timer = setTimeout(stop, LOCAL_CANVAS_ENCODE_DEADLINE_MS);
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) return stop();
    try { canvas.toBlob(finish, type, quality); }
    catch { stop(); }
  });
}
