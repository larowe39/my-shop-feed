import { localPhotoReviewEvidence } from "./localPhotoReviewEvidence.ts";
import type { LabelBrand, LabelObservation, LabelProduct } from "./photoLabelCatalogEvidence.ts";
import { isCurrentPhotoReview, type ReviewScope } from "./photoSuggestionReview.ts";

type LocalCatalogProduct = LabelProduct & Readonly<{ tradeItemCodes?: readonly string[] }>;
type LocalRecognition = { labels: LabelObservation[]; printedCodes: string[] };
type LocalRecognitionResult =
  | { state: "unavailable" | "stale" | "empty" }
  | { state: "ready"; scope: ReviewScope; evidence: ReturnType<typeof localPhotoReviewEvidence> };

const DEFAULT_RECOGNITION_DEADLINE_MS = 4_000;

function pickedDeviceUri(value: string): boolean {
  if (value.length > 4096 || /[\u0000-\u001f\u007f\\]/u.test(value)) return false;
  try {
    const uri = new URL(value);
    if (uri.username || uri.password || uri.port || uri.search || uri.hash || uri.pathname.length <= 1) return false;
    return (value.startsWith("file:///") && uri.protocol === "file:" && !uri.host) ||
      (value.startsWith("content://") && uri.protocol === "content:" && /^[a-z0-9_.-]+$/i.test(uri.hostname));
  } catch {
    return false;
  }
}

function readLocalRecognition(raw: unknown): LocalRecognition {
  if (!raw || typeof raw !== "object") return { labels: [], printedCodes: [] };
  const value = raw as Record<string, unknown>;
  const labels = Array.isArray(value.labels) ? value.labels.slice(0, 32).flatMap((entry: unknown) => {
    if (!entry || typeof entry !== "object") return [];
    const candidate = entry as Record<string, unknown>;
    return typeof candidate.text === "string" && candidate.text.length <= 160 &&
      typeof candidate.confidence === "number" && Number.isFinite(candidate.confidence)
      ? [{ text: candidate.text, confidence: candidate.confidence }] : [];
  }) : [];
  const printedCodes = Array.isArray(value.printedCodes) ? value.printedCodes.slice(0, 12)
    .filter((code): code is string => typeof code === "string" && code.length <= 40) : [];
  return { labels, printedCodes };
}

type DeviceReviewOptions = {
  explicitlyRequested: boolean;
  uri: string;
  requested: ReviewScope;
  current: () => ReviewScope;
  readOnDevice: (uri: string, signal: AbortSignal) => Promise<unknown>;
  brands: readonly LabelBrand[];
  products: readonly LocalCatalogProduct[];
  lifecycle?: AbortSignal;
  deadlineMs?: number;
};
type ReferenceScope = ReviewScope & Readonly<{ referenceRevision: number }>;

// The eventual adapter must read entirely on the device. This contract does
// not supply an analyzer or a network fallback; it never applies to a draft.
export function reviewRecognizedDevicePhoto(options: DeviceReviewOptions): Promise<LocalRecognitionResult> {
  return reviewLocalSource(options, () => true);
}

export function reviewRecognizedLabelReference({
  referenceUri, draftPhotoUri, requested, current, ...options
}: Omit<DeviceReviewOptions, "uri" | "requested" | "current"> & {
  referenceUri: string;
  draftPhotoUri: string;
  requested: ReferenceScope;
  current: () => ReferenceScope;
}): Promise<LocalRecognitionResult> {
  const revision = requested.referenceRevision;
  if (!options.explicitlyRequested || !Number.isSafeInteger(revision) || revision < 0 ||
      !pickedDeviceUri(referenceUri) || !pickedDeviceUri(draftPhotoUri) ||
      new URL(referenceUri).href === new URL(draftPhotoUri).href) return Promise.resolve({ state: "unavailable" });
  return reviewLocalSource({ ...options, uri: referenceUri, requested, current },
    (live) => live.referenceRevision === revision);
}

async function reviewLocalSource<Live extends ReviewScope>({
  explicitlyRequested, uri, requested, current, readOnDevice, brands, products, lifecycle,
  deadlineMs = DEFAULT_RECOGNITION_DEADLINE_MS,
}: Omit<DeviceReviewOptions, "current"> & { current: () => Live },
mayUseSource: (live: Live) => boolean): Promise<LocalRecognitionResult> {
  if (!explicitlyRequested || !pickedDeviceUri(uri)) return { state: "unavailable" };
  // Do not copy extras from the caller or accidentally return reference paths.
  const scope: ReviewScope = {
    photoRevision: requested.photoRevision,
    accountRevision: requested.accountRevision,
    requestRevision: requested.requestRevision,
  };
  const stillCurrent = () => {
    const live = current();
    return isCurrentPhotoReview(scope, live) && mayUseSource(live);
  };
  if (lifecycle?.aborted || !stillCurrent()) return { state: "stale" };
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop: () => void = () => {};
  const stopped = new Promise<null>((resolve) => {
    stop = () => {
      resolve(null);
      controller.abort();
    };
    lifecycle?.addEventListener("abort", stop, { once: true });
    timer = setTimeout(stop, deadlineMs);
  });
  try {
    const result = await Promise.race([
      stopped,
      Promise.resolve().then(() => {
        if (controller.signal.aborted || !stillCurrent()) return null;
        return readOnDevice(uri, controller.signal);
      }),
    ]);
    if (lifecycle?.aborted || !stillCurrent()) return { state: "stale" };
    if (result == null || controller.signal.aborted) return { state: "unavailable" };
    const { labels, printedCodes } = readLocalRecognition(result);
    const evidence = localPhotoReviewEvidence(labels, printedCodes, brands, products);
    return evidence.brand || evidence.product ? { state: "ready", scope, evidence } : { state: "empty" };
  } catch {
    // Adapter errors can contain paths or text extracted from the photo.
    return { state: lifecycle?.aborted || !stillCurrent() ? "stale" : "unavailable" };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    lifecycle?.removeEventListener("abort", stop);
  }
}
