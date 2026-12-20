import { Platform } from "react-native";
import { isBarcodeSourceTooLarge, MAX_BARCODE_SOURCE_BYTES, type BarcodeSourceSize } from "./barcodePhotoSourceSize";
import { catalogTradeItemForms } from "./catalogTradeItemCode";

export type PickedBarcodePhoto = { uri: string; fileName?: string | null } & BarcodeSourceSize;
const browserFixture = Platform.OS === "web" && process.env.EXPO_PUBLIC_PENCHANT_RETAIL_BARCODE_FIXTURE === "1" &&
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY === "offline-test-only" &&
  /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.EXPO_PUBLIC_SUPABASE_URL ?? "");
const iphonePilot = Platform.OS === "ios" && process.env.EXPO_PUBLIC_PENCHANT_LOCAL_RETAIL_BARCODE === "1";

export function canChooseBarcodeLabelPhoto() {
  return browserFixture || iphonePilot;
}

export function supportsPickedPhotoBarcode(photo?: PickedBarcodePhoto | null) {
  return !!photo && (browserFixture || (iphonePilot && photo.uri.startsWith("file:///") &&
    !!photo.width && !!photo.height));
}

export async function readPickedPhotoBarcode(photo: PickedBarcodePhoto, controller: AbortController): Promise<{ code: string } | "ambiguous" | "too-large" | null> {
  if (!supportsPickedPhotoBarcode(photo) || controller.signal.aborted) return null;
  const sourceSize = browserFixture && photo.fileName === "fixture-large-label.jpg"
    ? { fileSize: MAX_BARCODE_SOURCE_BYTES + 1 } : photo;
  if (isBarcodeSourceTooLarge(sourceSize)) return "too-large";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    const expired = new Promise<null>((resolve) => {
      onAbort = () => resolve(null);
      controller.signal.addEventListener("abort", onAbort, { once: true });
      timer = setTimeout(() => controller.abort(), 5_000);
    });
    return await Promise.race([expired, (async () => {
      if (browserFixture) {
        // Isolated UI fixture; never open or inspect the selected file.
        await new Promise<void>((resolve) => setTimeout(resolve, 500));
        if (controller.signal.aborted || photo.fileName === "fixture-no-code.png") return null;
        return photo.fileName === "fixture-multiple-codes.png" ? "ambiguous" as const : { code: "012345678905" };
      }
      const { inspectPickedIphoneBarcode } = await import("./iphoneRetailBarcodeReader");
      if (controller.signal.aborted) return null;
      const result = await inspectPickedIphoneBarcode(photo.uri, {
        width: photo.width ?? 0, height: photo.height ?? 0,
      }, controller.signal);
      if (controller.signal.aborted) return null;
      if (result.sourceTooLarge) return "too-large" as const;
      if (!result.printedCodes.length) return null;
      if (result.printedCodes.length > 1) return "ambiguous" as const;
      const [code] = result.printedCodes;
      return catalogTradeItemForms(code).length ? { code } : null;
    })()]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (onAbort) controller.signal.removeEventListener("abort", onAbort);
  }
}
