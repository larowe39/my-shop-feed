import { useState } from "react";
import { Linking } from "react-native";
import { createStoreLaunchGuard } from "../lib/storeLaunchGuard";

// Only receive a URL already validated by resolveStoreLink. Scope feedback to
// the listing and destination so old errors aren't shown on a new listing.
export function useListingStoreLaunch(
  listingId: string | null | undefined,
  storeLink: URL | null,
  recordClick: () => void,
) {
  const [launch] = useState(() => createStoreLaunchGuard());
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const href = storeLink?.href;
  const key = href ? JSON.stringify([listingId, href]) : null;
  const openStore = async () => {
    if (!href || !key) return;
    const result = await launch(key, () => {
      setFailedKey(null);
      recordClick();
      return Linking.openURL(href);
    });
    if (result === "failed") setFailedKey(key);
  };

  return { openStore, storeLaunchFailed: key !== null && failedKey === key };
}
