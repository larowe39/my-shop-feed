export type WebLabelBounds = Readonly<{ left: number; top: number; right: number; bottom: number }>;
export type WebLabelLine = Readonly<{ text: string; confidence: number; bounds?: WebLabelBounds }>;
export type LocalWebLabelRead =
  | Readonly<{ state: "read"; labels: readonly WebLabelLine[] }>
  | Readonly<{ state: "unsupported" | "cancelled" }>
  | Readonly<{ state: "unavailable"; reason: "browser" | "file-read" | "timeout" | "worker" }>;

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PIXELS = 8_000_000;
const ASSET = "/penchant-local-label-v1/recognize-worker.js";
const SPARSE_ASSET="/penchant-local-label-v1/recognize-sparse-worker.js";
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

type HeaderLimits = Readonly<{ maxSide: number; maxPixels: number }>;
const LABEL_LIMITS: HeaderLimits = { maxSide: 4096, maxPixels: MAX_PIXELS };
function dims(width: number, height: number, limits: HeaderLimits) {
  return width >= 32 && width <= limits.maxSide && height >= 32 && height <= limits.maxSide &&
    width * height <= limits.maxPixels ? { width, height } : null;
}

// Read bounded headers before handing anything to an image decoder. This read
// accepts actual picked bytes only, never an arbitrary URL, and rejects a MIME
// mismatch instead of trying to guess a file type in the worker.
export function inspectWebLabelImage(bytes: Uint8Array, mime: string) {
  if (bytes.byteLength > MAX_BYTES) return null;
  return inspectWebLabelHeader(bytes, mime, LABEL_LIMITS);
}

// A caller that has independently bounded total input size can inspect the
// leading header before allocating a different-purpose local bitmap.
export function inspectWebLabelHeader(bytes: Uint8Array, mime: string, limits: HeaderLimits) {
  if (bytes.byteLength < 24 || !Number.isFinite(limits.maxSide) || !Number.isFinite(limits.maxPixels)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === "image/png") {
    if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
        view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) return null;
    return dims(view.getUint32(16), view.getUint32(20), limits);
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
    if (SOF.has(marker) && length >= 8) return dims(view.getUint16(at + 5), view.getUint16(at + 3), limits);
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
export function readLocalWebLabel(blob:Blob,signal:AbortSignal,timeoutMs=15_000):Promise<LocalWebLabelRead>{
  return readLabelWithAsset(blob,signal,timeoutMs,ASSET);
}
// Optional source-only sparse reader; caller must explicitly request a local
// review. No fallback, no automatic fill, no arbitrary asset URL.
export function readSparseLocalWebLabel(blob:Blob,signal:AbortSignal,explicitReview:boolean,timeoutMs=15_000):Promise<LocalWebLabelRead>{
  if(!explicitReview)return Promise.resolve({state:"unsupported"});
  return readLabelWithAsset(blob,signal,timeoutMs,SPARSE_ASSET);
}
async function readLabelWithAsset(blob:Blob,signal:AbortSignal,timeoutMs:number,asset:typeof ASSET|typeof SPARSE_ASSET):Promise<LocalWebLabelRead>{
  if (signal.aborted) return { state: "cancelled" };
  if (typeof Blob === "undefined" || !(blob instanceof Blob) ||
      !["image/jpeg", "image/png"].includes(blob.type) || blob.size > MAX_BYTES || blob.size < 24) {
    return { state: "unsupported" };
  }
  if (typeof Worker === "undefined" || typeof WebAssembly === "undefined" || typeof location === "undefined" ||
      (location.protocol !== "https:" && !/^http:\/\/127\.0\.0\.1:\d+$/.test(location.origin))) {
    return { state: "unavailable", reason: "browser" };
  }
  // The same deadline includes the local byte read; late bytes never start a worker.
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
    const budget=Number.isFinite(timeoutMs)?Math.max(1,Math.min(20_000,timeoutMs)):15_000;
    timer = setTimeout(() => finish({ state: "unavailable", reason:"timeout" }),budget);
    void (async()=>{
      let bytes:ArrayBuffer;
      try{bytes=await blob.arrayBuffer();}catch{if(!ended)finish(signal.aborted?{state:"cancelled"}:{state:"unavailable",reason:"file-read"});return;}
      if(ended)return;if(signal.aborted)return abort();
      const size=inspectWebLabelImage(new Uint8Array(bytes),blob.type);
      if(!size)return finish({state:"unsupported"});
      try{
        coordinator = new Worker(new URL(asset, location.origin).href);
        coordinator.onerror=()=>finish({state:"unavailable",reason:"worker"});
        coordinator.onmessageerror=()=>finish({state:"unavailable",reason:"worker"});
        coordinator.onmessage=({data})=>finish(data?.type==="complete"?{state:"read",labels:cleanWorkerLines(data.labels)}:{state:"unavailable",reason:"worker"});
        coordinator.postMessage({...size,bytes},[bytes]);
      }catch{finish(signal.aborted?{state:"cancelled"}:{state:"unavailable",reason:"worker"});}
    })();
  });
}
