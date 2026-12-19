import { useEffect } from "react";
import { Platform } from "react-native";

// Only attach while there is something to lose. A browser may ignore this
// on mobile or before any interaction; this does not persist a draft.
export function useWebDraftUnloadWarning(hasDraft: boolean) {
  useEffect(() => {
    if (!hasDraft || Platform.OS !== "web" || typeof window === "undefined") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasDraft]);
}
