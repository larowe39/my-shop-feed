import { scanPreparedRetailJpeg } from "./localRetailBarcodeJpeg.ts";

export const BARCODE_SAMPLE_SIDE = 1280;
const MAX_SAMPLE_BYTES = 3 * 1024 * 1024;

type Sample = {
  uri: string;
  size: number;
  width: number;
  height: number;
  read(): Promise<Uint8Array>;
  remove(): void;
};

function localFilePath(value: string): string | null {
  if (!value.startsWith("file:///") || value.length > 4096) return null;
  try {
    const url = new URL(value);
    if (url.host || url.search || url.hash || url.pathname.length <= 1) return null;
    const pieces = url.pathname.split("/").map((part) => decodeURIComponent(part));
    if (pieces.some((part) => part === "." || part === ".." || part.includes("/") ||
        part.includes("\\") || [...part].some((char) => char.charCodeAt(0) < 32))) return null;
    return pieces.join("/");
  } catch {
    return null;
  }
}

export async function scanTemporaryRetailSample({
  sourceUri, cacheDirectory, signal, makeSample, analyze = scanPreparedRetailJpeg,
}: {
  sourceUri: string;
  cacheDirectory: string;
  signal?: AbortSignal;
  makeSample: (uri: string, signal?: AbortSignal) => Promise<Sample | null>;
  analyze?: typeof scanPreparedRetailJpeg;
}): Promise<{ printedCodes: string[] }> {
  const empty = { printedCodes: [] };
  const source = localFilePath(sourceUri);
  const directory = localFilePath(cacheDirectory);
  if (!source || !directory || signal?.aborted) return empty;

  let owned: Sample | undefined;
  try {
    const sample = await makeSample(sourceUri, signal);
    if (!sample) return empty;
    const path = localFilePath(sample.uri);
    const root = directory.endsWith("/") ? directory : directory + "/";
    if (!path || path === source || !path.startsWith(root)) return empty;
    owned = sample;
    const expectedBytes = sample.size;
    if (signal?.aborted || !Number.isSafeInteger(expectedBytes) || expectedBytes <= 0 || expectedBytes > MAX_SAMPLE_BYTES ||
        !Number.isSafeInteger(sample.width) || !Number.isSafeInteger(sample.height) ||
        Math.min(sample.width, sample.height) < 1 || Math.max(sample.width, sample.height) > BARCODE_SAMPLE_SIDE) return empty;
    const bytes = await sample.read();
    // The prepared file may have changed or become incomplete between
    // measuring and reading it. Analyze only the complete measured sample.
    if (signal?.aborted || bytes.length !== expectedBytes) return empty;
    const result = await analyze(bytes, signal);
    return signal?.aborted ? empty : result;
  } catch {
    return empty;
  } finally {
    try { owned?.remove(); } catch { /* Cache cleanup must not hide a usable review. */ }
  }
}
