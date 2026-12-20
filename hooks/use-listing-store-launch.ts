import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Linking } from "react-native";
import { createStoreLaunchGuard } from "../lib/storeLaunchGuard";

// Only receive a URL validated by resolveStoreLink. Each uninterrupted
// viewer/listing/destination context owns its duplicate guard and feedback.
export function useListingStoreLaunch(
  listingId: string | null | undefined,
  storeLink: URL | null,
  viewerId: string | null | undefined,
  recordClick: () => void,
) {
  const href = storeLink?.href;
  const key = href ? JSON.stringify([viewerId ?? null, listingId, href]) : null;
  const scope = useMemo(() => key ? { key, launch: createStoreLaunchGuard() } : null, [key]);
  const current = useRef<typeof scope>(null);
  const [failedScope, setFailedScope] = useState<typeof scope>(null);
  useLayoutEffect(() => {
    current.current = scope;
    return () => { current.current = null; };
  }, [scope]);
  const openStore = async () => {
    if (!href || !scope || current.current !== scope) return;
    const result = await scope.launch(scope.key, () => {
      setFailedScope(null);
      recordClick();
      return Linking.openURL(href);
    });
    if (result === "failed" && current.current === scope) setFailedScope(scope);
  };
  return { openStore, storeLaunchFailed: scope !== null && failedScope === scope };
}
