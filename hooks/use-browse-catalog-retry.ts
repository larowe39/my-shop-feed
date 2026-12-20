import { useLayoutEffect, useRef, useState, type ComponentProps, type RefObject } from "react";
import { Platform, type Pressable } from "react-native";

type RetryPress = Parameters<NonNullable<ComponentProps<typeof Pressable>["onPress"]>>[0];

export function useBrowseCatalogRetry({
  loading, failed, refresh, scope, primary, fallback, failureFallback, emptySuccess, successAction,
}: {
  loading: boolean;
  failed: boolean;
  refresh: () => Promise<void>;
  scope: string;
  primary: RefObject<unknown>;
  fallback?: RefObject<unknown>;
  failureFallback?: RefObject<unknown>;
  emptySuccess?: RefObject<unknown>;
  successAction?: RefObject<unknown>;
}) {
  const [retrying, setRetrying] = useState(false);
  const inFlight = useRef(false);
  const originRef = useRef<{ button: HTMLElement; scope: string; restoreRefresh: boolean } | null>(null);
  useLayoutEffect(() => {
    const origin = originRef.current;
    if (!origin) return;
    if (origin.scope !== scope) {
      originRef.current = null;
      return;
    }
    if (retrying || loading) return;
    originRef.current = null;
    if (document.activeElement !== origin.button && document.activeElement !== document.body) return;
    if (failed && origin.button.isConnected) return;
    const targets = failed ? [failureFallback?.current] : [
      emptySuccess?.current, origin.restoreRefresh ? successAction?.current : null, primary.current, fallback?.current,
    ];
    for (const node of targets) {
      if (node instanceof HTMLElement && node.getClientRects().length &&
          !node.closest('[aria-hidden="true"], [inert]')) {
        node.focus({ preventScroll: true });
        return;
      }
    }
  }, [emptySuccess, failed, failureFallback, fallback, loading, primary, retrying, scope, successAction]);

  const retry = async (event: RetryPress, read = refresh) => {
    if (inFlight.current || loading) return;
    inFlight.current = true;
    const target = event.target;
    const button = Platform.OS === "web" && target instanceof HTMLElement
      ? target.closest<HTMLElement>('[role="button"]') : null;
    originRef.current = button && button === document.activeElement
      ? { button, scope, restoreRefresh: button === successAction?.current } : null;
    setRetrying(true);
    try {
      await read();
    } finally {
      inFlight.current = false;
      setRetrying(false);
    }
  };
  return { retrying, retry };
}
