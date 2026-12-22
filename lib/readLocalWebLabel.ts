export type WebLabelBounds = Readonly<{ left: number; top: number; right: number; bottom: number }>;
export type WebLabelLine = Readonly<{ text: string; confidence: number; bounds?: WebLabelBounds }>;
export type LocalWebLabelRead =
  | Readonly<{ state: "read"; labels: readonly WebLabelLine[] }>
  | Readonly<{ state: "unsupported" | "unavailable" | "cancelled" }>;

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PIXELS = 8_000_000;
const ASSET = "/penchant-local-label-v1/recognize-worker.js";
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function dims(width: number, height: number) {
  return width >= 32 && width <= 4096 && height >= 32 && height <= 4096 &&
    width * height <= MAX_PIXELS ? { width, height } : null;
}

// Read bounded headers before handing anything to an image decoder. This read
// accepts actual picked bytes only, never an arbitrary URL, and rejects a MIME
// mismatch instead of trying to guess a file type in the worker.
export function inspectWebLabelImage(bytes: Uint8Array, mime: string) {
  if (bytes.byteLength < 24 || bytes.byteLength > MAX_BYTES) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === "image/png") {
    if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
        view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) return null;
    return dims(view.getUint32(16), view.getUint32(20));
  }
  if (mime !== "image/jpeg" || view.getUint16(0) !== 0xffd8) return null;
  const cap = Math.min(bytes.length, 65_536);
  for (let at = 2; at + 4 < cap;) {
    if (bytes[at++] !== 0xff) return null;
    while (at < cap && bytes[at] === 0xff) at++;
    const marker = bytes[at++];
    if (marker === 0xda || marker === 0xd9 || at + 2 >= cap) return null;
    const length = view.getUint16(at);
    if (length < 2 || at + length > cap) return null;
    if (SOF.has(marker) && length >= 8) return dims(view.getUint16(at + 5), view.getUint16(at + 3));
    at += length;
  }
  return null;
}

function cleanWorkerLines(value: unknown): WebLabelLine[] {
  if (!Array.isArray(value) || value.length > 32) return [];
  return value.flatMap((item: unknown) => {
    if (!item || typeof item !== "object") return [];
    const { text, confidence, bounds } = item as Record<string, unknown>;
    if (typeof text !== "string" || text.length > 160 || !text.trim() ||
        typeof confidence !== "number" || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) return [];
    const b = bounds as WebLabelBounds | undefined;
    const verified = b && [b.left, b.top, b.right, b.bottom].every(Number.isFinite) &&
      b.left >= 0 && b.top >= 0 && b.right <= 1 && b.bottom <= 1 && b.left < b.right && b.top < b.bottom;
    return [{ text: text.trim(), confidence, ...(verified && {
      bounds: { left: b.left, top: b.top, right: b.right, bottom: b.bottom },
    }) }];
  });
}

// The caller invokes this only after a deliberate scan of a separate close-up.
// Text is transient input for the catalog matcher, not a post or a log.
export async function readLocalWebLabel(blob: Blob, signal: AbortSignal, timeoutMs = 15_000): Promise<LocalWebLabelRead> {
  if (signal.aborted) return { state: "cancelled" };
  if (typeof Blob === "undefined" || !(blob instanceof Blob) ||
      !["image/jpeg", "image/png"].includes(blob.type) || blob.size > MAX_BYTES || blob.size < 24) {
    return { state: "unsupported" };
  }
  if (typeof Worker === "undefined" || typeof WebAssembly === "undefined" || typeof location === "undefined" ||
      (location.protocol !== "https:" && !/^http:\/\/127\.0\.0\.1:\d+$/.test(location.origin))) {
    return { state: "unavailable" };
  }
  let bytes: ArrayBuffer;
  try { bytes = await blob.arrayBuffer(); } catch { return { state: signal.aborted ? "cancelled" : "unavailable" }; }
  if (signal.aborted) return { state: "cancelled" };
  const size = inspectWebLabelImage(new Uint8Array(bytes), blob.type);
  if (!size) return { state: "unsupported" };
  return new Promise((resolve) => {
    let coordinator: Worker | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ended = false;
    const finish = (read: LocalWebLabelRead) => {
      if (ended) return;
      ended = true;
      if (timer !== undefined) clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (coordinator) coordinator.terminate();
      resolve(read);
    };
    const abort = () => finish({ state: "cancelled" });
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) return abort();
    timer = setTimeout(() => finish({ state: "unavailable" }), Math.max(1, Math.min(20_000, timeoutMs)));
    try {
      coordinator = new Worker(new URL(ASSET, location.origin).href);
      coordinator.onerror = () => finish({ state: "unavailable" });
      coordinator.onmessageerror = () => finish({ state: "unavailable" });
      coordinator.onmessage = ({ data }) => finish(data?.type === "complete"
        ? { state: "read", labels: cleanWorkerLines(data.labels) } : { state: "unavailable" });
      coordinator.postMessage({ ...size, bytes }, [bytes]);
    } catch {
      finish({ state: signal.aborted ? "cancelled" : "unavailable" });
    }
  });
}
