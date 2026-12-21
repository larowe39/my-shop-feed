export type PublicPhotoAttempt = {
  attempt: number;
  phase: "loading" | "loaded" | "failed";
  afterLoad?: () => void;
};

export const MAX_PUBLIC_PHOTO_RETRIES = 2;
export const PUBLIC_PHOTO_WAIT_MS = 15_000;

export function finishPublicPhotoAttempt(
  current: PublicPhotoAttempt, attempt: number, result: "loaded" | "failed", afterLoad?: () => void,
): PublicPhotoAttempt {
  if (current.attempt !== attempt || current.phase !== "loading") return current;
  return result === "loaded" ? { attempt, phase: result, afterLoad } : { attempt, phase: result };
}

export function retryPublicPhotoAttempt(current: PublicPhotoAttempt): PublicPhotoAttempt {
  return current.phase === "failed" && current.attempt < MAX_PUBLIC_PHOTO_RETRIES
    ? { attempt: current.attempt + 1, phase: "loading" }
    : current;
}
