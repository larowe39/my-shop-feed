import { useEffect, type Dispatch, type SetStateAction } from "react";
import { finishPublicPhotoAttempt, PUBLIC_PHOTO_WAIT_MS, type PublicPhotoAttempt } from "../lib/publicPhotoAttempt";

// Each mounted image attempt gets one deadline. A stopped or unloaded image
// cannot expire a newer attempt or overturn a success that already settled.
export function usePublicPhotoDeadline(
  { attempt, phase }: PublicPhotoAttempt,
  setState: Dispatch<SetStateAction<PublicPhotoAttempt>>,
) {
  useEffect(() => {
    if (phase !== "loading") return;
    const timer = setTimeout(() => setState((current) =>
      finishPublicPhotoAttempt(current, attempt, "failed")), PUBLIC_PHOTO_WAIT_MS);
    return () => clearTimeout(timer);
  }, [attempt, phase, setState]);
}
